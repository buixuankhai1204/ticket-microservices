# T6: stub page 200 through Kong at http://127.0.0.1:38000 in task environment 550-booking-payments-t6 (stub mode on)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| stub page is served in stub mode | `GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111` | anonymous | 200 | 200 | ✅ |

<details>
<summary>stub page is served in stub mode: GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111 → 200</summary>

```json
{
  "request": null,
  "response": "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Stub payment</title></head>\n<body><main><h1>Stub payment page</h1><p>Payment 11111111-1111-1111-1111-111111111111</p>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"succeed\"><input type=\"hidden\" name=\"signature\" value=\"35b77810a14aeb8983f9cc23e0f29c769757bcf3ee0c7a847298f2964e8d4d69\"><button type=\"submit\">succeed</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"fail\"><input type=\"hidden\" name=\"signature\" value=\"41b301820eb2876e3ac9ca998fe65b61f9469e50bcfb00f66a380f0ffee76e8a\"><button type=\"submit\">fail</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"expire\"><input type=\"hidden\" name=\"signature\" value=\"f5bbe8dedea11c57932856c14ff9e566c8c94c2ef80130d92bbd9407bdb17395\"><button type=\"submit\">expire</button></form>\n</main></body></html>"
}
```

</details>

# T6: stub page 404 from a hand-started payment-service binary (not Kong, not the environment container) at http://127.0.0.1:38099 with PAYMENT_PROVIDER_MODE=live, database and Kafka of environment 550-booking-payments-t6

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| stub page is 404 when stub mode is off | `GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111` | anonymous | 404 | 404 | ✅ |

<details>
<summary>stub page is 404 when stub mode is off: GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111 → 404</summary>

```json
{
  "request": null,
  "response": "404 page not found\n"
}
```

</details>
