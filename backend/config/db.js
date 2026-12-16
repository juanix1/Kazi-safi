import mongoose from "mongoose";

export async function connectDB(uri, databaseName) {
  if (!uri) {
    throw new Error("MONGODB_URI is missing.");
  }

  await mongoose.connect(uri, {
    dbName: databaseName || "kazi_safi"
  });

  console.log("MongoDB connected successfully.");
  console.log("Database:", mongoose.connection.name);
}
