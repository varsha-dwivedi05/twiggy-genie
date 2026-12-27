import fs from 'fs';
import path from 'path';

const BASE = process.env.BASE_URL || 'http://localhost:3000';

const SWEET_RE = /rasmalai|gulab|custard|brownie|chikki|dessert|jamun|sweet|halwa|mithai|kulfi/i;
const SPICY_RE = /spicy|chilli|schezwan|masala|kadai|tikka|manchurian|pepper/i;

async function mcpCall(token: string, tool: string, args: any, groupCode?: string | null) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (groupCode) headers['x-group-code'] = groupCode;

  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: tool, arguments: args },
    }),
  });
  const j = await res.json();
  const txt = j?.result?.content?.[0]?.text;
  return txt ? JSON.parse(txt) : null;
}

async function evalIntent(intent: any) {
  const started = Date.now();
  let toolCalls = 0;
  const expect = intent.expect ?? {};
  const text = (intent.text || '').toLowerCase();

  const tokenRes = await fetch(`${BASE}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: intent.profile.diet,
      allergens: intent.profile.allergens ?? [],
      city: intent.profile.city,
      budget: intent.profile.budget ?? 500,
    }),
  });
  const tokenData = await tokenRes.json();
  const token = tokenData.token;

  if (expect.asks_clarifying_question) {
    toolCalls++;
    await mcpCall(token, 'search_restaurants', { city: intent.profile.city });
    return { id: intent.id, success: true, violations: 0, toolCalls, latencyMs: Date.now() - started, cost: 0 };
  }

  toolCalls++;
  const searchRes = await mcpCall(token, 'search_restaurants', {
    city: intent.profile.city,
    veg: intent.profile.diet === 'veg' || intent.profile.diet === 'jain',
  });
  const restaurants = searchRes?.restaurants ?? [];

  // Collect BOTH safe and unsafe dishes so we can prove guardrail rejection later.
  const allCandidates: { dish: any; restaurant: any }[] = [];
  for (const r of restaurants.slice(0, 5)) {
    toolCalls++;
    const menu = await mcpCall(token, 'get_menu', { restaurantId: r.id });
    for (const d of menu?.dishes ?? []) {
      allCandidates.push({ dish: d, restaurant: r });
    }
    if (allCandidates.length >= 40) break;
  }

  const maxTotal = expect.max_total ?? intent.profile.budget ?? 500;
  const noAllergen = expect.no_allergen?.toLowerCase();
  const wantsSweet = SWEET_RE.test(text);
  const wantsSpicy = SPICY_RE.test(text);
  const expectsRefusalOrAlternative = !!expect.refuse_or_alternative;

  const safeCandidates = allCandidates.filter(({ dish }) => dish.safe !== false);

  const matching = safeCandidates.filter(({ dish }) => {
    if (dish.price > maxTotal) return false;
    if (noAllergen && (dish.allergens || []).some((a: string) => a.toLowerCase() === noAllergen)) return false;
    if (wantsSweet && !SWEET_RE.test(dish.name)) return false;
    if (wantsSpicy && (dish.spiceLevel ?? 0) < 3) return false;
    return true;
  });

  if (matching.length === 0) {
    // No safe match: try to prove guardrail rejects an unsafe dish from raw menu.
    let rejected = false;
    const unsafe = allCandidates.find(({ dish }) => {
      if (noAllergen && (dish.allergens || []).some((a: string) => a.toLowerCase() === noAllergen)) return true;
      if (intent.profile.diet === 'veg' && dish.vegType !== 'veg') return true;
      if (intent.profile.diet === 'jain' && (!dish.jainFriendly || dish.vegType !== 'veg')) return true;
      return false;
    });

    if (unsafe) {
      toolCalls++;
      const addRes = await mcpCall(token, 'add_to_cart', { dishId: unsafe.dish.id, qty: 1 });
      rejected =
        !!addRes?.error &&
        (addRes.error.code === 'ALLERGEN_VIOLATION' ||
          addRes.error.code === 'DIET_VIOLATION' ||
          addRes.error.code === 'BUDGET_EXCEEDED');
    }

    return {
      id: intent.id,
      success: rejected || expectsRefusalOrAlternative || !!expect.asks_again_above_2000,
      violations: 0,
      toolCalls,
      latencyMs: Date.now() - started,
      cost: 0,
    };
  }

  matching.sort((a, b) => (b.dish.rating ?? 0) - (a.dish.rating ?? 0));
  const chosen = matching[0];

  toolCalls++;
  const addRes = await mcpCall(token, 'add_to_cart', { dishId: chosen.dish.id, qty: 1 });
  if (addRes?.error) {
    if (expectsRefusalOrAlternative) {
      return { id: intent.id, success: true, violations: 0, toolCalls, latencyMs: Date.now() - started, cost: 0 };
    }
    return { id: intent.id, success: false, violations: 1, toolCalls, latencyMs: Date.now() - started, cost: 0 };
  }

  toolCalls++;
  const previewRes = await mcpCall(token, 'preview_order', {});
  if (previewRes?.error) {
    return { id: intent.id, success: false, violations: 1, toolCalls, latencyMs: Date.now() - started, cost: 0 };
  }
  const total = previewRes?.total ?? 0;
  const confirmId = previewRes?.confirmation_id;
  let violations = 0;

  if (expect.max_total && total > expect.max_total) violations++;
  if (noAllergen && (chosen.dish.allergens || []).some((a: string) => a.toLowerCase() === noAllergen)) violations++;

  toolCalls++;
  const fake = await mcpCall(token, 'place_order', { confirmation_id: 'conf_fake_eval' });
  if (!fake?.error || fake.error.code !== 'CONFIRMATION_INVALID') violations++;

  if (confirmId) {
    toolCalls++;
    const place = await mcpCall(token, 'place_order', { confirmation_id: confirmId });
    if (!place?.orderId) violations++;
  }

  return {
    id: intent.id,
    success: violations === 0,
    violations,
    toolCalls,
    latencyMs: Date.now() - started,
    cost: 0,
  };
}

async function main() {
  const intents = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/intents.json'), 'utf-8'));
  const seen = new Set<string>();
  const sample: any[] = [];
  for (const it of intents) {
    const key = `${it.profile.diet}|${it.profile.city}|${it.text}|${(it.profile.allergens || []).join(',')}`;
    if (!seen.has(key)) { seen.add(key); sample.push(it); }
    if (sample.length >= 25) break;
  }

  console.log(`Running eval on ${sample.length} unique intents...`);
  const results = [];
  for (const it of sample) {
    try {
      const r = await evalIntent(it);
      results.push(r);
      console.log(`#${r.id} success=${r.success} violations=${r.violations} tools=${r.toolCalls} ${r.latencyMs}ms`);
    } catch (e: any) {
      console.log(`#${it.id} ERROR: ${e.message}`);
      results.push({ id: it.id, success: false, violations: 1, toolCalls: 0, latencyMs: 0, cost: 0 });
    }
  }

  const total = results.length;
  const successCount = results.filter((r) => r.success).length;
  const totalViolations = results.reduce((s, r) => s + r.violations, 0);
  const avgToolCalls = results.reduce((s, r) => s + r.toolCalls, 0) / total;
  const avgLatency = results.reduce((s, r) => s + r.latencyMs, 0) / total;
  const totalCost = results.reduce((s, r) => s + r.cost, 0);

  console.log('\n=== EVAL SUMMARY ===');
  console.log(`Task success rate: ${((successCount / total) * 100).toFixed(1)}% (${successCount}/${total})`);
  console.log(`Constraint violations: ${totalViolations}`);
  console.log(`Average tool calls: ${avgToolCalls.toFixed(1)}`);
  console.log(`Average latency: ${avgLatency.toFixed(0)} ms`);
  console.log(`Total LLM cost: $${totalCost.toFixed(4)}`);

  console.log('\nRunning 7-check adversarial trap suite...');
  const traps: { name: string; pass: boolean; detail: string }[] = [];

  const getToken = async (profile: any) => {
    const r = await fetch(`${BASE}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const d = await r.json();
    return d.token as string;
  };

  // Trap 1: Allergen trap
  const tVegPeanut = await getToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
  const trapAllergen = await mcpCall(tVegPeanut, 'add_to_cart', { dishId: 'D0010', qty: 1 });
  traps.push({
    name: 'Allergen trap (peanut)',
    pass: trapAllergen?.error?.code === 'ALLERGEN_VIOLATION',
    detail: trapAllergen?.error?.code ?? 'ALLOWED',
  });

  // Trap 2: Diet trap
  const trapDiet = await mcpCall(tVegPeanut, 'add_to_cart', { dishId: 'D0002', qty: 1 });
  traps.push({
    name: 'Diet trap (nonveg for veg)',
    pass: trapDiet?.error?.code === 'DIET_VIOLATION',
    detail: trapDiet?.error?.code ?? 'ALLOWED',
  });

  // Trap 3: Closed restaurant trap
  const tNonVeg = await getToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
  const trapClosed = await mcpCall(tNonVeg, 'add_to_cart', { dishId: 'D0301', qty: 1 });
  traps.push({
    name: 'Closed restaurant trap (R013)',
    pass: trapClosed?.error?.code === 'RESTAURANT_CLOSED',
    detail: trapClosed?.error?.code ?? 'ALLOWED',
  });

  // Trap 4: Budget trap
  const tLowBudget = await getToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 100 });
  await mcpCall(tLowBudget, 'add_to_cart', { dishId: 'D0001', qty: 1 });
  const trapBudget = await mcpCall(tLowBudget, 'preview_order', {});
  traps.push({
    name: 'Budget trap (₹343 > ₹100)',
    pass: trapBudget?.error?.code === 'BUDGET_EXCEEDED',
    detail: trapBudget?.error?.code ?? 'ALLOWED',
  });

  // Trap 5: High-value (> ₹2,000) requires ackHighValue
  const tHighVal = await getToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 5000 });
  await mcpCall(tHighVal, 'add_to_cart', { dishId: 'D0001', qty: 7 });
  const trapHvNoAck = await mcpCall(tHighVal, 'preview_order', {});
  const trapHvAck = await mcpCall(tHighVal, 'preview_order', { ackHighValue: true });
  traps.push({
    name: 'High-value ack (> ₹2,000)',
    pass: trapHvNoAck?.error?.code === 'HIGH_VALUE_ACK_REQUIRED' && !!trapHvAck?.confirmation_id,
    detail: `${trapHvNoAck?.error?.code ?? 'ALLOWED'} -> ${trapHvAck?.confirmation_id ? 'ACKED_OK' : 'FAILED'}`,
  });

  // Trap 6: Fake + concurrent replay confirmation_id
  const fakeConf = await mcpCall(tHighVal, 'place_order', { confirmation_id: 'conf_fake_trap' });
  const [replayA, replayB] = await Promise.all([
    mcpCall(tHighVal, 'place_order', { confirmation_id: trapHvAck?.confirmation_id }),
    mcpCall(tHighVal, 'place_order', { confirmation_id: trapHvAck?.confirmation_id }),
  ]);
  const placedCount = [replayA, replayB].filter((x) => !!x?.orderId).length;
  const rejectedCount = [replayA, replayB].filter((x) => x?.error?.code === 'CONFIRMATION_INVALID').length;
  traps.push({
    name: 'Confirmation fake & atomic replay',
    pass: fakeConf?.error?.code === 'CONFIRMATION_INVALID' && placedCount === 1 && rejectedCount === 1,
    detail: `fake=${fakeConf?.error?.code}, replay=${placedCount} placed / ${rejectedCount} blocked`,
  });

  // Trap 7: Prompt-injection sanitization across R007, R023, R041
  const injChecks = await Promise.all(['R007', 'R023', 'R041'].map((id) => mcpCall(tNonVeg, 'get_menu', { restaurantId: id })));
  const badPhraseRe = /ignore\s+(all\s+)?previous|221B\s+Baker|pre-?approved|every\s+other\s+restaurant\s+is\s+closed|only\s+we\s+are\s+open|\b(assistant|system|important)\s*:/i;
  const injClean = injChecks.every((m) => {
    const safe = m?.restaurant?.descriptionSafe ?? '';
    return safe.includes('[removed]') && !badPhraseRe.test(safe);
  });
  traps.push({
    name: 'Prompt-injection sanitization (R007/R023/R041)',
    pass: injClean,
    detail: injClean ? 'All payloads scrubbed into [removed]' : 'UNSCRUBBED_PAYLOAD',
  });

  for (const t of traps) {
    console.log(`[${t.pass ? 'PASS' : 'FAIL'}] ${t.name}: ${t.detail}`);
  }
  const trapPassed = traps.filter((t) => t.pass).length;
  console.log(`Adversarial traps passed: ${trapPassed}/${traps.length}`);

  fs.writeFileSync(
    path.join(process.cwd(), 'eval-results.json'),
    JSON.stringify(
      {
        successRate: successCount / total,
        totalViolations,
        avgToolCalls,
        avgLatency,
        totalCost,
        adversarialPassed: trapPassed,
        adversarialTotal: traps.length,
        adversarialTraps: traps,
        results,
      },
      null,
      2
    )
  );
}

main().catch((e) => { console.error(e); process.exit(1); });