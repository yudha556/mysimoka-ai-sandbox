import { Hono } from 'hono';
import { healthRoute } from './routes/health.route.js';
import { authRoute } from './routes/auth.route.js';
import { chatRoute } from './routes/chat.route.js';
const app = new Hono();
app.route('/', healthRoute);
app.route('/auth', authRoute);
app.route('/chat', chatRoute);
export default app;
