import { MongoClient } from "mongodb";
import { env } from "../config";
const globalDb = globalThis as typeof globalThis & {
  mongoPromise?: Promise<MongoClient>;
};
export async function client() {
  if (!globalDb.mongoPromise) {
    const connection = new MongoClient(env("MONGODB_URI"), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
    });
    globalDb.mongoPromise = connection.connect().catch((error) => {
      globalDb.mongoPromise = undefined;
      throw error;
    });
  }
  return globalDb.mongoPromise;
}
export async function database() {
  return (await client()).db(process.env.MONGODB_DB || "lead_finder");
}
export async function closeDatabase() {
  if (globalDb.mongoPromise) await (await globalDb.mongoPromise).close();
  globalDb.mongoPromise = undefined;
}
