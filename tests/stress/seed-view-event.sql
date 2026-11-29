INSERT INTO events (id, name, description, venue, starts_at, ends_at)
VALUES (
    '7e57e7e0-0000-4000-8000-000000000001',
    'Load test concert',
    'Seeded for the view-event load test',
    'Load Test Arena',
    now() + interval '30 days',
    now() + interval '30 days 3 hours'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO seats (event_id, section, row, number, price_minor)
SELECT '7e57e7e0-0000-4000-8000-000000000001', 'A', r::text, n::text, 5000
FROM generate_series(1, 25) AS r, generate_series(1, 20) AS n
ON CONFLICT (event_id, section, row, number) DO NOTHING;
