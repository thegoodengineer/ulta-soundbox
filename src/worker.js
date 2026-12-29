export { Box, Meter } from './box.js';

const BOXES_PER_VISITOR = 200; // a whole office or college can share one address
const ACTIONS_PER_DAY = 2500;
const err = (status, error) => Response.json({ error }, { status });

async function visitor(req) {
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`ulta:${ip}`));
  return 'v' + [...new Uint8Array(d).slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const meter = env.METER.get(env.METER.idFromName('meter'));
    const box = (id) => env.BOX.get(env.BOX.idFromName(id), { locationHint: 'apac' });

    if (url.pathname === '/api/box' && req.method === 'POST') {
      if (!(await meter.take(await visitor(req), BOXES_PER_VISITOR))) return err(429, 'Too many new boxes from here today.');
      const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
      const id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => abc[b % abc.length]).join('');
      const { key } = await box(id).create(await req.json().catch(() => ({})));
      return Response.json({ id, key });
    }

    const m = url.pathname.match(/^\/(?:api\/box|hook)\/([a-z2-9]{12})(\/.*)$/);
    if (!m) return err(404, 'Not found.');
    const [, id, rest] = m;
    const isHook = url.pathname.startsWith('/hook/');
    const isSocket = !isHook && rest === '/ws';

    if (isSocket) {
      if (req.headers.get('upgrade') !== 'websocket') return err(426, 'Expected a websocket.');
    } else {
      if (req.method !== 'POST') return err(405, 'Use POST.');
      const free = rest === '/settings' || rest === '/wipe' || rest === '/undo';
      if (!free && !(await meter.take('all', ACTIONS_PER_DAY))) return err(429, 'The demo has used up its voice for today.');
    }
    return box(id).fetch(new Request(new URL(isHook ? `/hook${rest}` : rest, 'http://box'), req));
  },
};
