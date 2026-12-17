import express, { type Express, type Request, type Response } from 'express';

import { connectDB } from './lib/db.ts';

const app: Express = express();

app.get('/', (req: Request, res: Response) => {
  res.send('Hello World!');
});

const startServer = async (): Promise<void> => {
  await connectDB();
  app.listen(3000);
};

startServer().catch((error: unknown) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});

export default app