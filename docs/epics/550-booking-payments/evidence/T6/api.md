# T6: stub payment page

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| stub page is served in stub mode | `GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111` | anonymous | 200 | 200 | ✅ |

<details>
<summary>stub page is served in stub mode: GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111 → 200</summary>

```json
{
  "request": null,
  "response": "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Stub payment</title></head>\n<body><main><h1>Stub payment page</h1><p>Payment 11111111-1111-1111-1111-111111111111</p>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"succeed\"><input type=\"hidden\" name=\"signature\" value=\"50330110f13075c1e6d79259044c1ffaeb639e24e2a373e8f1b6c5357847a27d\"><button type=\"submit\">succeed</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"fail\"><input type=\"hidden\" name=\"signature\" value=\"73d801bc42e15fa5b2cab157058ba146cdaa67fbbd16e09ddff90615aeb38610\"><button type=\"submit\">fail</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"expire\"><input type=\"hidden\" name=\"signature\" value=\"41f61a373a4b8bf51488becbb784fadb85808afe824f861a2935c042fc7be581\"><button type=\"submit\">expire</button></form>\n</main></body></html>"
}
```

</details>

# T6: stub page with stub mode off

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
