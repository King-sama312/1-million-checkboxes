import Redis from "ioredis";
import dotenv from "dotenv/config";


function createRedisConnection() {
  // If a REDIS_URL is provided by the hosting service, use it.
  // Otherwise, default to local configuration.
  const connectionString = process.env.REDIS_URL;

  if (connectionString) {
    return new Redis(connectionString);
  }

  return new Redis({
    host: "localhost",
    port: 6379,
  });
}

const redis = createRedisConnection();
const publisher = createRedisConnection();
const subscriber = createRedisConnection();

export { publisher, subscriber, redis };