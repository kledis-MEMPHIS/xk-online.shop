const json = (body, status, origin) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(origin ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    } : {})
  }
});

function validOrigin(request, env) {
  const origin = request.headers.get('Origin');
  const allowed = [
    'https://kledis-memphis.github.io',
    ...(env.ALLOWED_ORIGIN || '').split(',').map((value) => value.trim()).filter(Boolean)
  ];
  return origin && allowed.includes(origin) ? origin : null;
}

function logFailure(event, error, database = false) {
  // Never log request bodies, customer fields, Discord responses, or secret URLs.
  const details = { errorType: error?.name || 'Error' };
  if (database) {
    const message = String(error?.message || '');
    const safeDiagnostic = message.match(/(?:no such table|no such column): [A-Za-z_][A-Za-z0-9_]*/i)
      || message.match(/\b(?:SQLITE_BUSY|SQLITE_ERROR|SQLITE_CONSTRAINT|D1_ERROR)\b/i);
    details.databaseDiagnostic = safeDiagnostic?.[0] || 'unclassified D1 failure';
  }
  console.error(`[reviews] ${event}`, details);
}

function cleanText(value, limit) {
  return typeof value === 'string' ? value.trim() : '';
}

function validateReview(data) {
  const review = {
    name: cleanText(data.name, 80),
    email: cleanText(data.email, 254),
    rating: Number(data.rating),
    title: cleanText(data.title, 150),
    comment: cleanText(data.comment, 3500),
    requestId: cleanText(data.requestId, 80)
  };
  const errors = [];
  if (!review.name) errors.push('Enter your name.');
  if (review.name.length > 80) errors.push('Name must be 80 characters or fewer.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(review.email)) errors.push('Enter a valid email address.');
  if (review.email.length > 254) errors.push('Email address is too long.');
  if (!Number.isInteger(review.rating) || review.rating < 1 || review.rating > 5) errors.push('Choose a rating from 1 to 5.');
  if (!review.title) errors.push('Enter a review title.');
  if (review.title.length > 150) errors.push('Review title must be 150 characters or fewer.');
  if (!review.comment) errors.push('Write your review.');
  if (review.comment.length > 3500) errors.push('Review must be 3500 characters or fewer.');
  if (!/^[0-9a-f-]{36}$/i.test(review.requestId)) errors.push('Refresh the page and try again.');
  return { review, errors };
}

async function submitReview(request, env, origin) {
  const webhookUrl = env.DISCORD_WEBHOOK || env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    console.error('[reviews] missing_webhook_secret', { expected: 'DISCORD_WEBHOOK' });
    return json({ ok: false, error: 'Review notifications are not configured.' }, 503, origin);
  }
  if (!env.REVIEW_DB) {
    console.error('[reviews] missing_d1_binding', { expected: 'REVIEW_DB' });
    return json({ ok: false, error: 'Review service is not configured.' }, 503, origin);
  }
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return json({ ok: false, error: 'Send the review as JSON.' }, 415, origin);
  }
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > 12_000) return json({ ok: false, error: 'Review is too large.' }, 413, origin);

  let rawBody;
  try {
    rawBody = await request.text();
  } catch {
    return json({ ok: false, error: 'Invalid request body.' }, 400, origin);
  }
  if (new TextEncoder().encode(rawBody).byteLength > 12_000) {
    return json({ ok: false, error: 'Review is too large.' }, 413, origin);
  }
  let data;
  try {
    data = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: 'Invalid request body.' }, 400, origin);
  }
  const { review, errors } = validateReview(data || {});
  if (errors.length) return json({ ok: false, error: errors.join(' ') }, 400, origin);

  const webhook = new URL(webhookUrl);
  if (webhook.protocol !== 'https:' || webhook.hostname !== 'discord.com' || !webhook.pathname.startsWith('/api/webhooks/')) {
    return json({ ok: false, error: 'Review service is not configured.' }, 503, origin);
  }

  let claim;
  try {
    await env.REVIEW_DB.prepare("DELETE FROM review_requests WHERE created_at < unixepoch() - 2592000").run();
    claim = await env.REVIEW_DB.prepare(
      "INSERT OR IGNORE INTO review_requests (request_id, state, created_at) VALUES (?, 'pending', unixepoch())"
    ).bind(review.requestId).run();
  } catch (error) {
    logFailure('d1_claim_failed', error, true);
    return json({ ok: false, error: 'Review database unavailable. Please try again shortly.' }, 503, origin);
  }
  if (!claim.meta?.changes) {
    let prior;
    try {
      prior = await env.REVIEW_DB.prepare('SELECT state FROM review_requests WHERE request_id = ?')
        .bind(review.requestId).first();
    } catch (error) {
      logFailure('d1_duplicate_check_failed', error, true);
      return json({ ok: false, error: 'Review database unavailable. Please try again shortly.' }, 503, origin);
    }
    if (prior?.state === 'delivered') return json({ ok: true, duplicate: true }, 200, origin);
    return json({ ok: false, error: 'This review is already being processed. Please wait and try again.' }, 409, origin);
  }

  const embed = {
    title: 'New XK Online Shop Review',
    color: 0x7052c8,
    fields: [
      { name: 'Customer name', value: review.name, inline: true },
      { name: 'Customer email', value: review.email, inline: true },
      { name: 'Star rating', value: `${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)} (${review.rating}/5)`, inline: true },
      { name: 'Review title', value: review.title },
      { name: 'Review comment', value: review.comment }
    ],
    timestamp: new Date().toISOString(),
    footer: { text: 'XK Online Shop · Customer review' }
  };

  let discordResponse;
  try {
    discordResponse = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }, null, 0),
      redirect: 'error'
    });
  } catch (error) {
    logFailure('discord_request_failed', error);
    discordResponse = null;
  }

  if (!discordResponse?.ok) {
    if (discordResponse) console.error('[reviews] discord_rejected', { status: discordResponse.status });
    try {
      await env.REVIEW_DB.prepare("DELETE FROM review_requests WHERE request_id = ? AND state = 'pending'")
        .bind(review.requestId).run();
    } catch (error) {
      logFailure('d1_failed_delivery_cleanup_failed', error, true);
    }
    return json({ ok: false, error: 'Discord could not accept the review. Please try again.' }, 502, origin);
  }

  try {
    await env.REVIEW_DB.prepare("UPDATE review_requests SET state = 'delivered' WHERE request_id = ?")
      .bind(review.requestId).run();
  } catch (error) {
    logFailure('d1_delivery_mark_failed', error, true);
    // Discord accepted the embed; report success even if deduplication bookkeeping had a fault.
    return json({ ok: true, duplicate: false }, 200, origin);
  }
  return json({ ok: true, duplicate: false }, 200, origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/reviews') return json({ ok: false, error: 'Not found.' }, 404);
    const origin = validOrigin(request, env);
    if (!origin) {
      console.warn('[reviews] origin_rejected', { origin: request.headers.get('Origin') || 'missing' });
      return json({ ok: false, error: 'This site is not allowed to submit reviews.' }, 403);
    }
    if (request.method === 'OPTIONS') return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
      }
    });
    if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405, origin);
    try {
      return await submitReview(request, env, origin);
    } catch (error) {
      logFailure('request_processing_failed', error);
      return json({ ok: false, error: 'The review service encountered an error. Please try again.' }, 500, origin);
    }
  }
};
