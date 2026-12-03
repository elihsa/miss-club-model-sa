const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

const { setCors } = require('../lib/cors');
const { isAdminRequest } = require('../lib/requireAdmin');

// Event creation/editing is admin-only: the admin panel is the only place
// events may be created or changed. Mutations need a valid Supabase session
// token for a known admin email; GET stays public.

async function handler(req, res) {
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return getEvents(req, res);
  }

  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') {
    if (!(await isAdminRequest(req))) {
      return res.status(401).json({ error: 'Unauthorized - admin sign-in required to change events' });
    }
    if (req.method === 'POST') return createEvent(req, res);
    if (req.method === 'PUT') return updateEvent(req, res);
    return deleteEvent(req, res);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

async function getEvents(req, res) {
  try {
    // Public API - only show launched events.
    // The admin panel can pass ?admin=true to see all events, but that view
    // includes unpublished events, so it requires an admin session too.
    const isAdmin = req.query.admin === 'true' && (await isAdminRequest(req));

    let query = supabase
      .from('events')
      .select('*')
      .order('event_date', { ascending: true });

    if (!isAdmin) {
      query = query.eq('status', 'launched');
    }

    const { data, error } = await query;

    // Attach active ticket tiers (+ paid sold counts) when requested, so the
    // public events pages can render Buy Tickets without extra round-trips.
    // Admins (?admin=true&include=tiers) also get inactive tiers for editing.
    if (!error && req.query.include === 'tiers' && Array.isArray(data) && data.length) {
      try {
        const { soldCounts } = require('../lib/ticketTiers');
        const eventIds = data.map(e => e.id);
        let tierQuery = supabase
          .from('ticket_tiers')
          .select('*')
          .in('event_id', eventIds)
          .order('display_order', { ascending: true })
          .order('price_cents', { ascending: true });
        if (!isAdmin) tierQuery = tierQuery.eq('is_active', true);
        const { data: tiers, error: tierErr } = await tierQuery;
        if (tierErr) throw tierErr;
        const sold = await soldCounts(supabase, (tiers || []).map(t => t.id));
        const byEvent = {};
        (tiers || []).forEach(t => {
          t.sold = sold[t.id] || 0;
          (byEvent[t.event_id] = byEvent[t.event_id] || []).push(t);
        });
        data.forEach(e => { e.ticket_tiers = byEvent[e.id] || []; });
      } catch (tierEx) {
        // Ticketing tables not created yet: degrade gracefully, no tiers.
        console.warn('include=tiers failed:', tierEx.message);
        data.forEach(e => { e.ticket_tiers = []; });
      }
    }

    if (error) {
      // If status column doesn't exist, retry without filter
      if (error.message && error.message.includes('status')) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from('events')
          .select('*')
          .order('event_date', { ascending: true });
        if (fallbackError) throw fallbackError;
        return res.status(200).json(fallbackData || []);
      }
      throw error;
    }

    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Get events error:', error);
    return res.status(500).json({ error: error.message });
  }
}

async function createEvent(req, res) {
  try {
    const body = req.body;

    let posterUrl = null;
    if (body.poster) {
      const { error } = await supabase.storage
        .from('events')
        .upload(`posters/${Date.now()}-${body.poster.name}`, body.poster, {
          cacheControl: '3600',
          upsert: false
        });

      if (error) throw error;

      const { data: urlData } = supabase.storage
        .from('events')
        .getPublicUrl(`posters/${Date.now()}-${body.poster.name}`);

      posterUrl = urlData.publicUrl;
    }

    // Build event object, only include status if column exists
    const eventData = {
      name: body.name || 'Untitled Event',
      event_date: body.date || new Date().toISOString().split('T')[0],
      event_time: body.time,
      location: body.location,
      description: body.description,
      poster_url: posterUrl,
      created_at: new Date().toISOString()
    };

    // Only add status if the column exists (check by trying to insert)
    // For now, we'll include it and let Supabase handle it - if column missing, it will error
    // and we'll strip it on retry
    eventData.status = body.status || 'pending';

    const { data, error } = await supabase
      .from('events')
      .insert([eventData])
      .select()
      .single();

    if (error) {
      // If status column doesn't exist, retry without it
      if (error.message && error.message.includes('status')) {
        const eventDataNoStatus = {
          name: body.name || 'Untitled Event',
          event_date: body.date || new Date().toISOString().split('T')[0],
          event_time: body.time,
          location: body.location,
          description: body.description,
          poster_url: posterUrl,
          created_at: new Date().toISOString()
        };
        const { data: d, error: e2 } = await supabase.from('events').insert([eventDataNoStatus]).select().single();
        if (e2) throw e2;
        return res.status(201).json({
          status: 'success',
          data: d
        });
      }
      throw error;
    }

    return res.status(201).json({
      status: 'success',
      data: data
    });
  } catch (error) {
    console.error('Create event error:', error);
    return res.status(500).json({ error: error.message });
  }
}

async function updateEvent(req, res) {
  try {
    const { id } = req.query;
    const body = req.body;

    if (body.poster) {
      if (body.old_poster_url) {
        const oldFileName = body.old_poster_url.split('/').pop();
        await supabase.storage.from('events').remove([`posters/${oldFileName}`]);
      }

      const { error } = await supabase.storage
        .from('events')
        .upload(`posters/${Date.now()}-${body.poster.name}`, body.poster, {
          cacheControl: '3600',
          upsert: false
        });

      if (error) throw error;

      const { data: urlData } = supabase.storage
        .from('events')
        .getPublicUrl(`posters/${Date.now()}-${body.poster.name}`);

      body.poster_url = urlData.publicUrl;
    }

    // Build update data, only include status field if present
    const updateData = {
      name: body.name,
      event_date: body.date,
      event_time: body.time,
      location: body.location,
      description: body.description,
      poster_url: body.poster_url
    };

    // Only add status if it's provided and not undefined
    if (body.status !== undefined) {
      updateData.status = body.status;
    }

    const { data, error } = await supabase
      .from('events')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      // If status column doesn't exist, retry without it
      if (error.message && error.message.includes('status')) {
        const updateDataNoStatus = {
          name: body.name,
          event_date: body.date,
          event_time: body.time,
          location: body.location,
          description: body.description,
          poster_url: body.poster_url
        };
        const { data: d, error: e2 } = await supabase.from('events').update(updateDataNoStatus).eq('id', id).select().single();
        if (e2) throw e2;
        return res.status(200).json({
          status: 'success',
          data: d
        });
      }
      throw error;
    }

    return res.status(200).json({
      status: 'success',
      data: data
    });
  } catch (error) {
    console.error('Update event error:', error);
    return res.status(500).json({ error: error.message });
  }
}

async function deleteEvent(req, res) {
  try {
    const { id } = req.query;

    const { data: event } = await supabase
      .from('events')
      .select('poster_url')
      .eq('id', id)
      .single();

    if (event?.poster_url) {
      const fileName = event.poster_url.split('/').pop();
      await supabase.storage.from('events').remove([`posters/${fileName}`]);
    }

    const { error } = await supabase
      .from('events')
      .delete()
      .eq('id', id);

    if (error) throw error;

    return res.status(200).json({
      status: 'success',
      message: 'Event deleted successfully'
    });
  } catch (error) {
    console.error('Delete event error:', error);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = handler;
