import mongoose from 'mongoose';

export async function connectDB(uri) {
  const mongoURI = uri || process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/skinguard';
  try {
    const conn = await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[MongoDB] Connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (error) {
    console.error(`[MongoDB] Connection error: ${error.message}`);
    throw error;
  }
}

export async function disconnectDB() {
  try {
    await mongoose.disconnect();
    console.log('[MongoDB] Disconnected');
  } catch (error) {
    console.error(`[MongoDB] Disconnection error: ${error.message}`);
  }
}

