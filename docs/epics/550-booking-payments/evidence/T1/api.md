# T1: payment-service behind Kong

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| payments need a token | `GET /api/v1/payments` | anonymous | 401 | 401 | ✅ |

<details>
<summary>payments need a token: GET /api/v1/payments → 401</summary>

```json
{
  "request": null,
  "response": {
    "message": "Unauthorized"
  }
}
```

</details>
