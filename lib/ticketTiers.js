// Shared ticket-tier helpers: normalise admin-supplied tiers and sync them
// to the ticket_tiers table. Used by /api/events_create (create) and
// /api/admin updateRecord (edit). Prices arrive in rands from the admin UI
// and are stored as cents.

function normalizeTier(raw, index) {
  const t = raw || {};
  const name = String(t.name || '').trim();
  if (!name) return { error: `Ticket tier ${index + 1} is missing a name` };

  let priceCents = t.price_cents;
  if (priceCents === undefined || priceCents === null || priceCents === '') {
    const rands = t.price === '' || t.price === undefined || t.price === null ? '0' : t.price;
    const n = Number(rands);
    if (!isFinite(n) || n < 0) return { error: `Ticket tier "${name}" has an invalid price` };
    priceCents = Math.round(n * 100);
  }
  priceCents = Math.round(Number(priceCents));
  if (!isFinite(priceCents) || priceCents < 0) return { error: `Ticket tier "${name}" has an invalid price` };

  let capacity = t.capacity;
  if (capacity === '' || capacity === undefined || capacity === null) {
    capacity = null; // unlimited
  } else {
    capacity = Math.floor(Number(capacity));
    if (!isFinite(capacity) || capacity < 0) return { error: `Ticket tier "${name}" has an invalid capacity` };
  }

  return {
    tier: {
      name,
      description: String(t.description || '').trim() || null,
      price_cents: priceCents,
      capacity,
      display_order: Number.isFinite(Number(t.display_order)) ? Number(t.display_order) : index,
      is_active: t.is_active !== false
    },
    id: t.id || null
  };
}

// Validate the tier set against the event's venue capacity. When a venue
// capacity is set, every tier must have its own capacity and the tiers
// together may not exceed it - we cannot sell a thousand tickets to a venue
// that holds a hundred.
function validateTiersVsVenue(tiers, venueCapacity) {
  if (venueCapacity === null || venueCapacity === undefined || venueCapacity === '') return null;
  const cap = Math.floor(Number(venueCapacity));
  if (!isFinite(cap) || cap < 0) return 'The venue capacity is invalid';
  let sum = 0;
  for (let i = 0; i < tiers.length; i++) {
    const raw = tiers[i] || {};
    if (raw.is_active === false) continue;
    const name = String(raw.name || `Ticket tier ${i + 1}`).trim() || `Ticket tier ${i + 1}`;
    if (raw.capacity === '' || raw.capacity === undefined || raw.capacity === null) {
      return `Ticket tier "${name}" needs a capacity because this event has a venue capacity`;
    }
    const c = Math.floor(Number(raw.capacity));
    if (!isFinite(c) || c < 0) return `Ticket tier "${name}" has an invalid capacity`;
    sum += c;
  }
  if (sum > cap) {
    return `The ticket tiers total ${sum} tickets, more than the venue capacity of ${cap}`;
  }
  return null;
}

// Replace the event's tier set with `tiers`:
//  - entries with an id update that tier (and reactivate it)
//  - entries without an id insert a new tier
//  - existing tiers missing from the list are deactivated (never deleted, so
//    order history and capacity counts stay intact)
async function syncTiers(supabase, eventId, tiers, venueCapacity) {
  const venueError = validateTiersVsVenue(tiers, venueCapacity);
  if (venueError) return { error: venueError };

  const { data: existing, error: fetchErr } = await supabase
    .from('ticket_tiers')
    .select('id')
    .eq('event_id', eventId);
  if (fetchErr) throw fetchErr;

  const keepIds = [];
  const results = [];

  for (let i = 0; i < tiers.length; i++) {
    const { tier, id, error } = normalizeTier(tiers[i], i);
    if (error) return { error };
    if (id) {
      const { error: upErr } = await supabase
        .from('ticket_tiers')
        .update(tier)
        .eq('id', id)
        .eq('event_id', eventId);
      if (upErr) throw upErr;
      keepIds.push(id);
      results.push({ id, ...tier });
    } else {
      const { data: inserted, error: inErr } = await supabase
        .from('ticket_tiers')
        .insert([{ ...tier, event_id: eventId }])
        .select()
        .single();
      if (inErr) throw inErr;
      keepIds.push(inserted.id);
      results.push(inserted);
    }
  }

  const toDeactivate = (existing || []).map(r => r.id).filter(id => !keepIds.includes(id));
  if (toDeactivate.length) {
    const { error: deactErr } = await supabase
      .from('ticket_tiers')
      .update({ is_active: false })
      .in('id', toDeactivate);
    if (deactErr) throw deactErr;
  }

  return { tiers: results, deactivated: toDeactivate };
}

// Sold (paid) ticket counts per tier id for a set of tier ids.
async function soldCounts(supabase, tierIds) {
  const counts = {};
  if (!tierIds.length) return counts;
  const { data, error } = await supabase
    .from('ticket_order_items')
    .select('tier_id, quantity, ticket_orders!inner(status)')
    .in('tier_id', tierIds)
    .eq('ticket_orders.status', 'paid');
  if (error) throw error;
  (data || []).forEach(row => {
    counts[row.tier_id] = (counts[row.tier_id] || 0) + row.quantity;
  });
  return counts;
}

module.exports = { normalizeTier, syncTiers, soldCounts, validateTiersVsVenue };
