# T1: payment-service liveness (direct port)

| Step | Request | As | Expected | Got | Result |
|---|---|---|---|---|---|
| service is alive | `GET /healthz` | anonymous | 200 | 200 | ✅ |
| service is ready | `GET /readyz` | anonymous | 200 | 200 | ✅ |

<details>
<summary>service is alive: GET /healthz → 200</summary>

```json
{
  "request": null,
  "response": null
}
```

</details>

<details>
<summary>service is ready: GET /readyz → 200</summary>

```json
{
  "request": null,
  "response": null
}
```

</details>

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
