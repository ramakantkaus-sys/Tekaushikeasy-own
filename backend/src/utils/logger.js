const state = {
  startedAt: Date.now(),
  requestsTotal: 0,
  status2xx: 0,
  status4xx: 0,
  status5xx: 0,
  totalLatencyMs: 0
};

function logJson(level, event, meta = {}) {
  const payload = { ts: new Date().toISOString(), level, event, ...meta };
  if (level === 'error') console.error(JSON.stringify(payload));
  else if (process.env.LOG_JSON === '1' || level === 'warn') console.log(JSON.stringify(payload));
}

function recordRequestMetric(statusCode, durationMs) {
  state.requestsTotal += 1;
  state.totalLatencyMs += durationMs;
  if (statusCode >= 500) state.status5xx += 1;
  else if (statusCode >= 400) state.status4xx += 1;
  else state.status2xx += 1;
}

function getMetricsSnapshot() {
  const mem = process.memoryUsage();
  return {
    uptime_seconds: Math.round((Date.now() - state.startedAt) / 1000),
    requests_total: state.requestsTotal,
    requests_2xx: state.status2xx,
    requests_4xx: state.status4xx,
    requests_5xx: state.status5xx,
    avg_latency_ms: state.requestsTotal > 0 ? Math.round((state.totalLatencyMs / state.requestsTotal) * 100) / 100 : 0,
    memory_rss_mb: Math.round((mem.rss / 1048576) * 10) / 10,
    memory_heap_mb: Math.round((mem.heapUsed / 1048576) * 10) / 10
  };
}

module.exports = { logJson, recordRequestMetric, getMetricsSnapshot };
