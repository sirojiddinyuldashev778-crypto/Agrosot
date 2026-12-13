// Vercel funksiyasi: hamma /api/* so'rovlar bitta umumiy kodga (src/worker.mjs) boradi.
import { handleApi } from '../src/worker.mjs';
const env = () => ({ SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_KEY: process.env.SUPABASE_KEY });
export function GET(request) { return handleApi(request, env()); }
export function POST(request) { return handleApi(request, env()); }
