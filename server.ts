import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { resolveTikTokUrl } from './server/tiktokResolver.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.get('/api/resolve-tiktok', async (req, res) => {
    const rawParam = req.query.url;
    const rawUrl = typeof rawParam === 'string' ? rawParam : '';
    if (!rawUrl || rawUrl.length > 500) {
      res.status(400).json({ error: 'URL TikTok tidak valid.' });
      return;
    }

    const resolved = await resolveTikTokUrl(rawUrl);
    if (!resolved) {
      res.status(422).json({
        error:
          'Tidak dapat membaca ID video dari link pendek TikTok tersebut. Silakan salin link panjang (tiktok.com/@username/video/...).',
      });
      return;
    }

    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(resolved);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bina Aquatik SC server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
