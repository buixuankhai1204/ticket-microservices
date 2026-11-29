import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const baseUrl = text('STRESS_EVENT_URL', 'http://localhost:8082');
const eventId = text('STRESS_EVENT_ID', '7e57e7e0-0000-4000-8000-000000000001');
const profile = text('STRESS_PROFILE', 'same-time');
const p95 = num('STRESS_P95_MS', 300);

const rateLimited = new Counter('rate_limited_429');

function text(name, fallback) {
  return __ENV[name] || fallback;
}

function num(name, fallback) {
  const value = Number(text(name, fallback));
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive whole number, got ${__ENV[name]}`);
  }
  return value;
}

function rampingUsers(stages) {
  return {
    views: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: stages.map(([duration, target]) => ({ duration, target })),
      gracefulRampDown: '10s',
    },
  };
}

const profiles = {
  'same-time': () => ({
    views: {
      executor: 'per-vu-iterations',
      vus: num('STRESS_USERS', 500),
      iterations: 1,
      maxDuration: '1m',
    },
  }),

  load: () => {
    const users = num('STRESS_USERS', 500);
    return rampingUsers([
      ['30s', users],
      [text('STRESS_DURATION', '2m'), users],
      ['15s', 0],
    ]);
  },

  spike: () => {
    const peak = num('STRESS_USERS', 2000);
    const normal = Math.min(50, peak);
    return rampingUsers([
      ['10s', normal],
      ['30s', normal],
      ['10s', peak],
      ['1m', peak],
      ['10s', normal],
      ['30s', normal],
      ['5s', 0],
    ]);
  },

  soak: () => {
    const users = num('STRESS_USERS', 100);
    return rampingUsers([
      ['1m', users],
      [text('STRESS_DURATION', '1h'), users],
      ['1m', 0],
    ]);
  },

  stress: () => {
    const first = num('STRESS_RATE', 100);
    const scenarios = {};
    [1, 2, 4, 8, 16].forEach((factor, step) => {
      const rate = first * factor;
      scenarios[`views_${rate}_per_s`] = {
        executor: 'constant-arrival-rate',
        rate,
        timeUnit: '1s',
        duration: '30s',
        startTime: `${step * 40}s`,
        gracefulStop: '5s',
        preAllocatedVUs: Math.min(Math.ceil(rate / 4), 400),
        maxVUs: Math.min(rate, 2000),
      };
    });
    return scenarios;
  },
};

if (!profiles[profile]) {
  throw new Error(`STRESS_PROFILE must be one of ${Object.keys(profiles).join(', ')}, got ${profile}`);
}

const scenarios = profiles[profile]();

const thresholds = {
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
  'http_req_duration{name:get_event}': [`p(95)<${p95}`],
  'http_req_duration{name:list_seats}': [`p(95)<${p95}`],
};

if (profile === 'stress') {
  for (const name of Object.keys(scenarios)) {
    thresholds[`http_req_duration{scenario:${name}}`] = [`p(95)<${p95}`];
    thresholds[`http_req_failed{scenario:${name}}`] = ['rate<0.01'];
    thresholds[`dropped_iterations{scenario:${name}}`] = ['count==0'];
  }
}

export const options = {
  scenarios,
  thresholds,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

const usersPauseBetweenViews = ['load', 'spike', 'soak'].includes(profile);

export function setup() {
  const res = http.get(`${baseUrl}/api/v1/events/${eventId}`);
  if (res.status !== 200) {
    fail(
      `cannot view event ${eventId} at ${baseUrl} (status ${res.status}). ` +
        'Start event-service and load tests/stress/seed-view-event.sql.',
    );
  }
}

function view(name, path) {
  const res = http.get(`${baseUrl}${path}`, { tags: { name } });
  if (res.status === 429) {
    rateLimited.add(1);
  }
  check(res, {
    [`${name} returned the event`]: (r) => r.status === 200 && r.body.includes(eventId),
  });
}

export default function () {
  view('get_event', `/api/v1/events/${eventId}`);
  view('list_seats', `/api/v1/events/${eventId}/seats?limit=100`);
  if (usersPauseBetweenViews) {
    sleep(1 + Math.random() * 2);
  }
}
