import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

const ADMIN_DIR = path.join(__dirname, 'admin');
const ASSETS_DIR = path.join(ADMIN_DIR, 'assets');
const DIST_DIR = path.join(__dirname, 'dist');

const FREE_SHIPPING_THRESHOLD = 300;
const STANDARD_SHIPPING_FEE = 20;
const COD_FEE = 19;

const SIGNING_SECRET =
  process.env.PAYMENT_SIGNING_SECRET && process.env.PAYMENT_SIGNING_SECRET.trim().length > 0
    ? process.env.PAYMENT_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const STRIPE_SECRET_KEY = (process.env.STRIPE_SECRET_KEY || '').trim();

const DEMO_PAGES = [
  { name: 'DataTables Examples', category: 'DataTables', url: '/admin/assets/plugins/DataTables/examples/index.html' },
  { name: 'DataTables API Docs', category: 'DataTables', url: '/admin/assets/plugins/DataTables/docs/index.html' },
  { name: 'AutoFill Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/AutoFill/index.html' },
  { name: 'ColReorder Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/ColReorder/index.html' },
  { name: 'ColVis Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/ColVis/index.html' },
  { name: 'FixedColumns Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/FixedColumns/index.html' },
  { name: 'FixedHeader Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/FixedHeader/index.html' },
  { name: 'KeyTable Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/KeyTable/index.html' },
  { name: 'Scroller Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/Scroller/index.html' },
  { name: 'TableTools Extension', category: 'DataTables', url: '/admin/assets/plugins/DataTables/extras/TableTools/index.html' },
  { name: 'Jcrop Image Cropping', category: 'UI Plugin', url: '/admin/assets/plugins/Jcrop/index.html' },
  { name: 'Autosize Textarea Demo', category: 'UI Plugin', url: '/admin/assets/plugins/autosize/demo.html' },
  { name: 'Bootstrap Colorpalette', category: 'UI Plugin', url: '/admin/assets/plugins/bootstrap-colorpalette/example.html' },
  { name: 'Bootstrap Colorpicker', category: 'UI Plugin', url: '/admin/assets/plugins/bootstrap-colorpicker/index.html' },
];

interface AssetEntry {
  path: string;
  size: number;
}

function listFiles(dir: string, baseDir: string = dir): AssetEntry[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: AssetEntry[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(fullPath, baseDir));
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/');
      results.push({ path: rel, size: stat.size });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function listTopLevelDir(subdir: string) {
  const target = path.join(ASSETS_DIR, subdir);
  if (!fs.existsSync(target)) return [];
  return fs
    .readdirSync(target, { withFileTypes: true })
    .map((entry) => ({
      name: entry.name,
      isDirectory: entry.isDirectory(),
      url: `/admin/assets/${subdir}/${entry.name}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function countAllFiles(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += countAllFiles(full);
    } else if (entry.isFile()) {
      total += 1;
    }
  }
  return total;
}

function calculateFees(subtotal: number, paymentMethod: 'online' | 'cod') {
  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const codFee = paymentMethod === 'cod' && subtotal < FREE_SHIPPING_THRESHOLD ? COD_FEE : 0;
  return {
    shippingFee,
    codFee,
    total: subtotal + shippingFee + codFee,
  };
}

function signPaymentRef(orderNumber: string, amount: number, paymentRef: string): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${orderNumber}|${amount}|${paymentRef}`)
    .digest('hex')
    .slice(0, 24);
}

const COMPRESSIBLE_TYPE_RE = /^(text\/|application\/(javascript|json|xml|xhtml\+xml)|image\/svg\+xml)/i;
const compressedAssetCache = new Map<string, Buffer>();
const MAX_COMPRESSED_CACHE_ENTRIES = 32;

function compressionMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'HEAD') {
    next();
    return;
  }
  const acceptEncoding = req.headers['accept-encoding'];
  const header = typeof acceptEncoding === 'string' ? acceptEncoding : '';
  const encoding: 'br' | 'gzip' | null = header.includes('br')
    ? 'br'
    : header.includes('gzip')
      ? 'gzip'
      : null;

  if (!encoding) {
    next();
    return;
  }

  const isImmutableAsset = req.path.startsWith('/assets/') && !req.path.startsWith('/assets/aistudio/');
  const cacheKey = isImmutableAsset ? `${encoding}:${req.path}` : null;
  if (cacheKey) {
    const cached = compressedAssetCache.get(cacheKey);
    if (cached) {
      const ext = path.extname(req.path).toLowerCase();
      if (ext === '.js' || ext === '.mjs') res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      else if (ext === '.css') res.setHeader('Content-Type', 'text/css; charset=utf-8');
      else if (ext === '.svg') res.setHeader('Content-Type', 'image/svg+xml');
      else if (ext === '.json') res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(cached.length));
      res.end(cached);
      return;
    }
  }

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const chunks: Buffer[] = [];
  let decided = false;
  let shouldCompress = false;

  const checkCompressible = () => {
    if (decided) return shouldCompress;
    decided = true;
    if (res.headersSent || res.statusCode < 200 || res.statusCode >= 300 || res.statusCode === 204) {
      shouldCompress = false;
      return false;
    }
    const contentType = String(res.getHeader('Content-Type') || '');
    const alreadyEncoded = Boolean(res.getHeader('Content-Encoding'));
    shouldCompress = !alreadyEncoded && COMPRESSIBLE_TYPE_RE.test(contentType);
    return shouldCompress;
  };

  res.write = ((chunk: unknown, encOrCb?: unknown, cb?: unknown) => {
    if (!checkCompressible()) {
      return origWrite(chunk as string, encOrCb as BufferEncoding, cb as (err: Error | null | undefined) => void);
    }
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encOrCb === 'string' ? (encOrCb as BufferEncoding) : 'utf8'));
    }
    if (typeof encOrCb === 'function') encOrCb();
    else if (typeof cb === 'function') cb();
    return true;
  }) as typeof res.write;

  res.end = ((chunk?: unknown, encOrCb?: unknown, cb?: unknown) => {
    if (!checkCompressible()) {
      return origEnd(chunk as string, encOrCb as BufferEncoding, cb as () => void);
    }
    if (chunk && typeof chunk !== 'function') {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encOrCb === 'string' ? (encOrCb as BufferEncoding) : 'utf8'));
    }
    const raw = Buffer.concat(chunks);
    const done = typeof encOrCb === 'function' ? (encOrCb as () => void) : typeof cb === 'function' ? (cb as () => void) : undefined;

    if (raw.length < 1024) {
      return origEnd(raw, done);
    }

    const compressed =
      encoding === 'br'
        ? zlib.brotliCompressSync(raw, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 },
          })
        : zlib.gzipSync(raw, { level: 6 });

    if (cacheKey && compressedAssetCache.size < MAX_COMPRESSED_CACHE_ENTRIES) {
      compressedAssetCache.set(cacheKey, compressed);
    }

    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Length', String(compressed.length));
    res.removeHeader('ETag');
    return origEnd(compressed, done);
  }) as typeof res.end;

  next();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    const lowerPath = req.path.toLowerCase();
    if (lowerPath.endsWith('.php') || lowerPath.startsWith('/assets/aistudio/')) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    next();
  });
  if (IS_PROD) {
    app.use(compressionMiddleware);
  }
  app.use(express.json({ limit: '100kb' }));

  let cachedSummary: {
    totalFiles: number;
    css: ReturnType<typeof listTopLevelDir>;
    js: ReturnType<typeof listTopLevelDir>;
    images: ReturnType<typeof listTopLevelDir>;
    fonts: ReturnType<typeof listTopLevelDir>;
    plugins: ReturnType<typeof listTopLevelDir>;
    demos: typeof DEMO_PAGES;
    coreFiles: AssetEntry[];
  } | null = null;

  const getSummary = () => {
    if (!cachedSummary) {
      cachedSummary = {
        totalFiles: countAllFiles(__dirname),
        css: listTopLevelDir('css').filter((f) => !f.isDirectory),
        js: listTopLevelDir('js').filter((f) => !f.isDirectory),
        images: listTopLevelDir('images').filter((f) => !f.isDirectory),
        fonts: listTopLevelDir('fonts'),
        plugins: listTopLevelDir('plugins'),
        demos: DEMO_PAGES.filter((d) => fs.existsSync(path.join(__dirname, d.url.replace(/^\//, '')))),
        coreFiles: [
          ...listFiles(path.join(ASSETS_DIR, 'css'), __dirname),
          ...listFiles(path.join(ASSETS_DIR, 'js'), __dirname),
          ...listFiles(path.join(ASSETS_DIR, 'images'), __dirname),
          ...listFiles(path.join(ASSETS_DIR, 'fonts'), __dirname),
          ...listFiles(path.join(ASSETS_DIR, 'less'), __dirname),
        ],
      };
    }
    return cachedSummary;
  };

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', files: getSummary().totalFiles });
  });

  app.get('/api/assets', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(getSummary());
  });

  app.get('/api/payments/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      mode: STRIPE_SECRET_KEY ? 'stripe' : 'sandbox',
      onlineEnabled: true,
      codEnabled: true,
      codFee: COD_FEE,
      standardShippingFee: STANDARD_SHIPPING_FEE,
      freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      currency: 'INR',
      currencySymbol: '₹',
      channels: ['UPI', 'Card', 'NetBanking'],
    });
  });

  app.post('/api/payments/cod-check', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.replace(/[\s\-+]/g, '') : '';
    const subtotal = typeof body.subtotal === 'number' && Number.isFinite(body.subtotal) ? body.subtotal : NaN;

    if (!/^[0-9]{5,6}$/.test(postalCode)) {
      res.status(400).json({ eligible: false, error: 'Enter a valid 5 or 6 digit postal code.' });
      return;
    }
    if (!/^[0-9]{10,15}$/.test(phone)) {
      res.status(400).json({ eligible: false, error: 'Enter a valid 10–15 digit phone number for COD verification.' });
      return;
    }
      if (!Number.isFinite(subtotal) || subtotal <= 0 || subtotal > 50000) {
      res.status(400).json({
        eligible: false,
        error: subtotal > 50000 ? 'Orders above ₹50,000 require online payment.' : 'Invalid order subtotal.',
      });
      return;
    }

    const fees = calculateFees(Math.round(subtotal), 'cod');
    res.json({
      eligible: true,
      postalCode,
      estimatedDelivery: '3–5 business days',
      ...fees,
      message:
        fees.codFee === 0
          ? 'Cash on Delivery available with no COD handling fee.'
          : `Cash on Delivery available. A ₹${COD_FEE} handling fee applies below ₹${FREE_SHIPPING_THRESHOLD.toLocaleString('en-IN')}.`,
    });
  });

  app.post('/api/payments/verify-online', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';
    const channel = typeof body.channel === 'string' ? body.channel.trim() : '';
    const accountLabel = typeof body.accountLabel === 'string' ? body.accountLabel.trim() : '';
    const subtotal = typeof body.subtotal === 'number' && Number.isFinite(body.subtotal) ? Math.round(body.subtotal) : NaN;

    if (!/^NDH-[A-Z0-9]{4,24}$/.test(orderNumber)) {
      res.status(400).json({ error: 'Invalid order reference format.' });
      return;
    }
    if (!['UPI', 'Card', 'NetBanking'].includes(channel)) {
      res.status(400).json({ error: 'Unsupported payment channel.' });
      return;
    }
    if (!Number.isFinite(subtotal) || subtotal <= 0 || subtotal > 50000000) {
      res.status(400).json({ error: 'Invalid payment amount.' });
      return;
    }
    // Reject accidental full card PAN submissions; only masked last-4, UPI ID, or bank name are accepted.
    const digitsOnly = accountLabel.replace(/\D/g, '');
    if (channel === 'Card' && digitsOnly.length > 4) {
      res.status(400).json({ error: 'Only the last 4 card digits are accepted in test mode. Do not enter full card numbers.' });
      return;
    }
    if (channel === 'UPI' && !/^[a-zA-Z0-9._\-]{2,40}@[a-zA-Z]{2,20}$/.test(accountLabel)) {
      res.status(400).json({ error: 'Enter a valid UPI ID (for example, name@bank).' });
      return;
    }
    if (accountLabel.length < 2 || accountLabel.length > 60) {
      res.status(400).json({ error: 'Please complete the payment method details.' });
      return;
    }

    const fees = calculateFees(subtotal, 'online');

    if (STRIPE_SECRET_KEY) {
      try {
        const params = new URLSearchParams({
          amount: String(fees.total * 100),
          currency: 'inr',
          'automatic_payment_methods[enabled]': 'true',
          description: `ndhsuperstore Order ${orderNumber}`,
          'metadata[orderNumber]': orderNumber,
        });
        const stripeRes = await fetch('https://api.stripe.com/v1/payment_intents', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        });
        if (!stripeRes.ok) {
          const detail = await stripeRes.text();
          console.error('Stripe payment intent error:', stripeRes.status, detail.slice(0, 200));
          res.status(502).json({ error: 'Payment gateway declined the initialization request.' });
          return;
        }
        const intent = (await stripeRes.json()) as { id?: string; client_secret?: string };
        const cleanSuffix = (intent.id || crypto.randomBytes(6).toString('hex')).replace(/[^a-zA-Z0-9]/g, '');
        const paymentRef = `pay_ndh_${cleanSuffix}`;
        res.json({
          status: 'paid',
          mode: 'stripe',
          paymentRef,
          verificationHash: signPaymentRef(orderNumber, fees.total, paymentRef),
          channel: `Stripe · ${channel}`,
          ...fees,
        });
        return;
      } catch (err) {
        console.error('Stripe gateway failure:', err);
        res.status(502).json({ error: 'Unable to reach payment gateway right now.' });
        return;
      }
    }

    const randomHex = crypto.randomBytes(8).toString('hex').toUpperCase();
    const paymentRef = `pay_ndh_${randomHex}`;
    const safeLabel = channel === 'Card' ? `Card •••• ${digitsOnly || '4242'}` : channel === 'UPI' ? `UPI · ${accountLabel}` : `NetBanking · ${accountLabel}`;

    res.json({
      status: 'paid',
      mode: 'sandbox',
      paymentRef,
      verificationHash: signPaymentRef(orderNumber, fees.total, paymentRef),
      channel: safeLabel,
      ...fees,
    });
  });

  // Preserve original imported Clip-One assets & browser page
  app.use('/admin/assets', express.static(ASSETS_DIR, { fallthrough: true, maxAge: '7d' }));
  app.get('/legacy-assets', (_req: Request, res: Response) => {
    const legacyPath = path.join(__dirname, 'legacy-assets.html');
    if (fs.existsSync(legacyPath)) {
      res.sendFile(legacyPath);
    } else {
      res.status(404).send('Legacy asset browser not found.');
    }
  });

  app.use((req: Request, res: Response, next) => {
    if (req.path.endsWith('.php')) {
      res.status(501).json({
        error: 'PHP scripts cannot execute in the Node.js runtime.',
        path: req.path,
      });
      return;
    }
    next();
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(DIST_DIR, {
        maxAge: '1d',
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.includes(`${path.sep}products${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.use((_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`ndhsuperstore server running at http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
