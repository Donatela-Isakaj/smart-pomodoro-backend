export interface Env {
  DB: D1Database;
}

type SessionType = "work" | "break";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname, searchParams } = url;

    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }));
    }

    if (request.method === "POST" && pathname === "/tasks") {
      const body = await request.json();
      const id = crypto.randomUUID();
      const name = String(body.name ?? "").trim();
      const category = body.category ? String(body.category).trim() : null;

      if (!name) {
        return withCors(json({ error: "Name is required" }, 400));
      }

      await env.DB.prepare(
        "INSERT INTO tasks (id, name, category) VALUES (?1, ?2, ?3)"
      )
        .bind(id, name, category)
        .run();

      const task = await env.DB.prepare("SELECT * FROM tasks WHERE id = ?1")
        .bind(id)
        .first();

      return withCors(json(task, 201));
    }

    if (request.method === "GET" && pathname === "/tasks") {
      const tasks = await env.DB.prepare(
        "SELECT * FROM tasks ORDER BY created_at DESC"
      ).all();
      return withCors(json(tasks.results ?? [], 200));
    }

    if (request.method === "POST" && pathname === "/sessions") {
      const body = await request.json();
      const id = crypto.randomUUID();
      const taskId = String(body.taskId ?? "");
      const startTime = String(body.startTime ?? "");
      const endTime = String(body.endTime ?? "");
      const duration = Number(body.duration ?? 0);
      const type = String(body.type ?? "") as SessionType;

      if (
        !taskId ||
        !startTime ||
        !endTime ||
        !duration ||
        !["work", "break"].includes(type)
      ) {
        return withCors(json({ error: "Invalid payload" }, 400));
      }

      await env.DB.prepare(
        `INSERT INTO sessions
         (id, task_id, start_time, end_time, duration_minutes, type)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
      )
        .bind(id, taskId, startTime, endTime, duration, type)
        .run();

      const session = await env.DB.prepare(
        "SELECT * FROM sessions WHERE id = ?1"
      )
        .bind(id)
        .first();

      return withCors(json(session, 201));
    }

    if (request.method === "GET" && pathname === "/stats") {
      const range = searchParams.get("range") ?? "weekly";
      const date =
        searchParams.get("date") ?? new Date().toISOString().slice(0, 10);

      if (range !== "weekly" && range !== "daily") {
        return withCors(json({ error: "Invalid range" }, 400));
      }

      const stats =
        range === "weekly"
          ? await buildWeeklyStats(env.DB, date)
          : await buildDailyStats(env.DB, date);

      return withCors(json(stats, 200));
    }

    return withCors(json({ error: "Not found" }, 404));
  }
} satisfies ExportedHandler<Env>;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function buildWeeklyStats(db: D1Database, date: string) {
  const summary = await db
    .prepare(
      `
      SELECT
        s.task_id as taskId,
        t.name as taskName,
        SUM(s.duration_minutes) as totalMinutes,
        COUNT(*) as pomodoroCount
      FROM sessions s
      JOIN tasks t ON t.id = s.task_id
      WHERE date(s.start_time) >= date(?1, '-6 days')
        AND date(s.start_time) <= date(?1)
      GROUP BY s.task_id
      ORDER BY totalMinutes DESC
      `
    )
    .bind(date)
    .all();

  const daily = await db
    .prepare(
      `
      SELECT
        date(start_time) as day,
        SUM(CASE WHEN type = 'work' THEN duration_minutes ELSE 0 END) as totalWorkMinutes
      FROM sessions
      WHERE date(start_time) >= date(?1, '-6 days')
        AND date(start_time) <= date(?1)
      GROUP BY day
      ORDER BY day
      `
    )
    .bind(date)
    .all();

  return {
    range: "weekly",
    refDate: date,
    tasks: summary.results ?? [],
    dailyFocus: daily.results ?? []
  };
}

async function buildDailyStats(db: D1Database, date: string) {
  const summary = await db
    .prepare(
      `
      SELECT
        s.task_id as taskId,
        t.name as taskName,
        SUM(s.duration_minutes) as totalMinutes,
        COUNT(*) as pomodoroCount
      FROM sessions s
      JOIN tasks t ON t.id = s.task_id
      WHERE date(s.start_time) = date(?1)
      GROUP BY s.task_id
      ORDER BY totalMinutes DESC
      `
    )
    .bind(date)
    .all();

  const total = await db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN type = 'work' THEN duration_minutes ELSE 0 END) as totalWorkMinutes,
        COUNT(CASE WHEN type = 'work' THEN 1 END) as pomodoroCount
      FROM sessions
      WHERE date(start_time) = date(?1)
      `
    )
    .bind(date)
    .first();

  return {
    range: "daily",
    refDate: date,
    tasks: summary.results ?? [],
    totalWorkMinutes: total?.totalWorkMinutes ?? 0,
    pomodoroCount: total?.pomodoroCount ?? 0
  };
}

