# T6: stub payment page

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| stub page is served in stub mode | `GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111` | anonymous | 200 | 200 | ✅ |

<details>
<summary>stub page is served in stub mode: GET /api/v1/payment-webhooks/stub/11111111-1111-1111-1111-111111111111 → 200</summary>

```json
{
  "request": null,
  "response": "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Stub payment</title></head>\n<body><main><h1>Stub payment page</h1><p>Payment 11111111-1111-1111-1111-111111111111</p>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"succeed\"><input type=\"hidden\" name=\"signature\" value=\"ff18c1b01e328027c03a2e4a4f872bbfefc782cc3d275382232d7742a2f425e3\"><button type=\"submit\">succeed</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"fail\"><input type=\"hidden\" name=\"signature\" value=\"e6a065fc7ee4cbd1b70017c29c02a9a5188b36ac7970d7543c9ffe3897d02a83\"><button type=\"submit\">fail</button></form>\n<form method=\"post\" action=\"/api/v1/payment-webhooks/stub\"><input type=\"hidden\" name=\"payment_id\" value=\"11111111-1111-1111-1111-111111111111\"><input type=\"hidden\" name=\"outcome\" value=\"expire\"><input type=\"hidden\" name=\"signature\" value=\"1215820d0605635a2ff29cdcebfca8c037fb07c14616c82badc246313bd76ab4\"><button type=\"submit\">expire</button></form>\n</main></body></html>"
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
