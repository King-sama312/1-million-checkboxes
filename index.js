import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import express from "express";
import { Server } from "socket.io";

import { publisher, subscriber, redis } from "./redis-connection.js";

import dotenv from "dotenv/config";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CHECKBOX_SIZE = 1000000;
const CHECKBOX_STATE_KEY = "checkbox-state";
const ROLE_COUNTS_KEY = "role-counts";
const CHUNK_SIZE = 5000;

// In-memory map of socket -> role (doesn't need Redis, local to this process)
const socketRoles = new Map();
const ROLE_COUNTS_CHANNEL = "internal-server:role-counts:update";

async function main() {
  const PORT = process.env.PORT || 4000;

  // Reset role counts on server start so we don't carry stale data
  await redis.hset(ROLE_COUNTS_KEY, "checker", 0, "unchecker", 0);

  const app = express();
  const server = http.createServer(app);

  const io = new Server();
  io.attach(server);

  await subscriber.subscribe("internal-server:checkbox:change");
  subscriber.on("message", (channel, message) => {
    if (channel === "internal-server:checkbox:change") {
      const { index, checked } = JSON.parse(message);
      io.emit("server:checkbox:change", { index, checked });
    }
  });

  await subscriber.subscribe(ROLE_COUNTS_CHANNEL);
  subscriber.on("message", (channel, message) => {
    if (channel === ROLE_COUNTS_CHANNEL) {
      const counts = JSON.parse(message);
      io.emit("server:role:counts", counts);
    }
  });

  async function getCheckboxState(index) {
    const existingState = await redis.get(CHECKBOX_STATE_KEY);
    if (existingState) {
      const data = JSON.parse(existingState);
      return data[index];
    }
    return false;
  }

  async function setCheckboxState(index, checked) {
    let existingState = await redis.get(CHECKBOX_STATE_KEY);
    let data;

    if (existingState) {
      data = JSON.parse(existingState);
    } else {
      data = new Array(CHECKBOX_SIZE).fill(false);
    }

    data[index] = checked;
    await redis.set(CHECKBOX_STATE_KEY, JSON.stringify(data));
  }

  async function getRoleCounts() {
    const counts = await redis.hgetall(ROLE_COUNTS_KEY);
    return {
      checker: parseInt(counts.checker || 0, 10),
      unchecker: parseInt(counts.unchecker || 0, 10),
    };
  }

  async function broadcastRoleCounts() {
    const counts = await getRoleCounts();
    await publisher.publish(ROLE_COUNTS_CHANNEL, JSON.stringify(counts));
  }

  io.on("connection", (socket) => {
    console.log(`A new socket has connected ${socket.id}`);

    // Send current counts directly to this socket on connect
    getRoleCounts().then((counts) => socket.emit("server:role:counts", counts));

    socket.on("client:role:select", async (role, callback) => {
      if (role !== "checker" && role !== "unchecker") {
        if (callback)
          callback({
            success: false,
            error: "Invalid role. Choose 'checker' or 'unchecker'.",
          });
        return;
      }

      // If socket already had a role, decrement old count
      const oldRole = socketRoles.get(socket.id);
      if (oldRole) {
        await redis.hincrby(ROLE_COUNTS_KEY, oldRole, -1);
      }

      socketRoles.set(socket.id, role);
      await redis.hincrby(ROLE_COUNTS_KEY, role, 1);

      console.log(`[Socket:${socket.id}] selected role: ${role}`);

      await broadcastRoleCounts();

      if (callback) callback({ success: true, role });
    });

    socket.on("client:checkbox:change", async (data) => {
      console.log(`[Socket:${socket.id}]:client:checkbox:change`, data);

      const role = socketRoles.get(socket.id);
      if (!role) {
        socket.emit("server:error", {
          message: "You must select a role before interacting with checkboxes.",
        });
        return;
      }

      if (role === "checker" && !data.checked) {
        socket.emit("server:error", {
          message: "Checkers can only check boxes, not uncheck them!",
        });
        return;
      }

      if (role === "unchecker" && data.checked) {
        socket.emit("server:error", {
          message: "Uncheckers can only uncheck boxes, not check them!",
        });
        return;
      }

      await setCheckboxState(data.index, data.checked);

      await publisher.publish(
        "internal-server:checkbox:change",
        JSON.stringify(data),
      );
    });

    socket.on("disconnect", async () => {
      const role = socketRoles.get(socket.id);
      if (role) {
        await redis.hincrby(ROLE_COUNTS_KEY, role, -1);
        socketRoles.delete(socket.id);
        await broadcastRoleCounts();
      }
      console.log(`Socket disconnected ${socket.id}`);
    });
  });

  app.use(express.static(join(__dirname, "public")));

  app.get("/health", (req, res) => {
    res.json({ message: "I am healthy, I eat green beans" });
  });

  app.get("/roles/counts", async (req, res) => {
    const counts = await getRoleCounts();
    res.json(counts);
  });

  app.get("/checkboxes/meta", (req, res) => {
    res.json({
      totalCount: CHECKBOX_SIZE,
      chunkSize: CHUNK_SIZE,
    });
  });

  app.get("/checkboxes/range", async (req, res) => {
    const start = parseInt(req.query.start) || 0;
    const count = Math.min(parseInt(req.query.count) || CHUNK_SIZE, CHUNK_SIZE);

    const actualStart = Math.max(0, start);
    const actualEnd = Math.min(start + count, CHECKBOX_SIZE);

    const existingState = await redis.get(CHECKBOX_STATE_KEY);
    let allData;

    if (existingState) {
      allData = JSON.parse(existingState);
    } else {
      allData = new Array(CHECKBOX_SIZE).fill(false);
    }

    const checkboxes = allData.slice(actualStart, actualEnd);

    res.json({
      start: actualStart,
      checkboxes,
    });
  });

  app.get("/checkboxes", async (req, res) => {
    const existingState = await redis.get(CHECKBOX_STATE_KEY);
    let allData;

    if (existingState) {
      allData = JSON.parse(existingState);
    } else {
      allData = new Array(CHECKBOX_SIZE).fill(false);
    }

    return res.json({ checkboxes: allData.slice(0, CHUNK_SIZE), start: 0 });
  });

  server.listen(PORT, () => {
    console.log(`Server is running on PORT http://localhost:${PORT}`);
  });
}

main();
