import dotenv from 'dotenv';
import { createApp } from './app.js';
import { connectDB } from './config/db.js';

dotenv.config();

const PORT = process.env.PORT || 5000;
const app = createApp();

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`[SkinGuard Server] Listening on port ${PORT}`);
      console.log(`[SkinGuard Server] Client Origin: ${process.env.CLIENT_ORIGIN || 'http://localhost:5180'}`);
    });
  } catch (err) {
    console.error('[SkinGuard Server] Fatal startup error:', err.message);
    process.exit(1);
  }
}

startServer();
