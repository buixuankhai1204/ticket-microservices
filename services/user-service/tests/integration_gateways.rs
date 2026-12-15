use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use chrono::{NaiveDate, TimeZone, Utc};
use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use user_service::adapter::email::{HttpEmailGateway, SmtpMailer, SmtpSettings, SmtpTls};
use user_service::adapter::payment::HttpPaymentGateway;
use user_service::domain::{
    ChargeOutcome, ChargeRequest, Delivery, DunningEmail, EmailGateway, EmailKind, MailError,
    Mailer, OutgoingEmail, PaymentError, PaymentGateway, PaymentMethodError, RescheduleNotice,
};
use uuid::Uuid;
use wiremock::matchers::{method, path};
use wiremock::{Mock, MockServer, ResponseTemplate};

fn charge_request() -> ChargeRequest {
    ChargeRequest {
        amount_minor: 1999,
        currency: "USD".to_string(),
        payment_method_id: "pm_secret_token".to_string(),
        idempotency_key: format!("renew:{}:2031-03-31", Uuid::new_v4()),
    }
}

fn dunning_email() -> DunningEmail {
    DunningEmail {
        to_user_id: Uuid::new_v4(),
        subscription_id: Uuid::new_v4(),
        template: "dunning_card_declined".to_string(),
        idempotency_key: Uuid::new_v4(),
        period_end: NaiveDate::from_ymd_opt(2031, 3, 31).unwrap(),
        amount_minor: 1999,
        currency: "USD".to_string(),
        dunning_attempt: 1,
        dunning_max: 4,
    }
}

fn payment_gateway(base_url: &str, timeout: Duration) -> HttpPaymentGateway {
    HttpPaymentGateway::new(base_url, "test-key".to_string(), timeout).unwrap()
}

fn email_gateway(base_url: &str, timeout: Duration) -> HttpEmailGateway {
    HttpEmailGateway::new(base_url, "test-key".to_string(), timeout).unwrap()
}

async fn provider(endpoint: &str, response: ResponseTemplate) -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path(endpoint))
        .respond_with(response)
        .mount(&server)
        .await;
    server
}

async fn charge_against(response: ResponseTemplate) -> Result<ChargeOutcome, PaymentError> {
    let server = provider("/v1/charges", response).await;
    payment_gateway(&server.uri(), Duration::from_secs(2))
        .charge(charge_request())
        .await
}

fn is_transient(result: &Result<ChargeOutcome, PaymentError>) -> bool {
    matches!(result, Err(PaymentError::Transient(_)))
}

async fn misbehaving_server(reply: &'static [u8]) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let _ = socket.write_all(reply).await;
        }
    });
    format!("http://{address}")
}

fn header(request: &wiremock::Request, name: &str) -> String {
    request
        .headers
        .get(name)
        .unwrap()
        .to_str()
        .unwrap()
        .to_string()
}

#[tokio::test]
async fn a_successful_charge_sends_the_idempotency_key_and_a_well_formed_request() {
    let server = provider(
        "/v1/charges",
        ResponseTemplate::new(201).set_body_json(json!({ "id": "ch_123" })),
    )
    .await;
    let request = charge_request();
    let key = request.idempotency_key.clone();

    let outcome = payment_gateway(&server.uri(), Duration::from_secs(2))
        .charge(request)
        .await
        .unwrap();

    assert_eq!(outcome.provider_charge_id, "ch_123");
    let received = server.received_requests().await.unwrap();
    assert_eq!(received.len(), 1);
    let sent = &received[0];
    assert_eq!(header(sent, "idempotency-key"), key);
    assert_eq!(header(sent, "authorization"), "Bearer test-key");
    assert!(header(sent, "content-type").starts_with("application/json"));
    let body: Value = serde_json::from_slice(&sent.body).unwrap();
    assert_eq!(
        body,
        json!({ "amount_minor": 1999, "currency": "USD", "payment_method_id": "pm_secret_token" })
    );
    assert!(!sent.url.as_str().contains("pm_secret_token"));
}

#[tokio::test]
async fn only_an_explicit_answer_says_whether_a_payment_method_is_the_callers() {
    let answers = [
        (200, json!({ "owned": true }), "owned"),
        (200, json!({ "owned": false }), "foreign"),
        (200, json!({}), "unavailable"),
        (401, json!({ "owned": false }), "unavailable"),
        (404, json!({ "owned": false }), "unavailable"),
        (503, json!({ "owned": true }), "unavailable"),
    ];
    let user_id = Uuid::new_v4();
    for (status, body, want) in answers {
        let server = provider(
            "/v1/payment_methods/verify",
            ResponseTemplate::new(status).set_body_json(body.clone()),
        )
        .await;

        let got = payment_gateway(&server.uri(), Duration::from_secs(2))
            .verify_payment_method(user_id, "pm_secret_token")
            .await;

        let got = match got {
            Ok(()) => "owned",
            Err(PaymentMethodError::NotOwned) => "foreign",
            Err(PaymentMethodError::Unavailable(_)) => "unavailable",
        };
        assert_eq!(got, want, "{status} {body}");
        let sent = &server.received_requests().await.unwrap()[0];
        assert_eq!(header(sent, "authorization"), "Bearer test-key");
        assert!(!sent.url.as_str().contains("pm_secret_token"));
        let sent: Value = serde_json::from_slice(&sent.body).unwrap();
        assert_eq!(
            sent,
            json!({ "customer_id": user_id, "payment_method_id": "pm_secret_token" })
        );
    }
}

#[tokio::test]
async fn a_decline_is_permanent_but_a_rejected_request_is_never_mistaken_for_one() {
    let declines = [
        ("card_declined", "card_declined"),
        ("expired_card", "expired_card"),
        ("insufficient_funds", "insufficient_funds"),
        ("something_new", "other"),
    ];
    for (code, want) in declines {
        let response =
            ResponseTemplate::new(402).set_body_json(json!({ "error": { "code": code } }));
        match charge_against(response).await {
            Err(PaymentError::Declined { code }) => assert_eq!(code, want),
            other => panic!("expected Declined({want}), got {other:?}"),
        }
    }
    match charge_against(ResponseTemplate::new(402)).await {
        Err(PaymentError::Declined { code }) => assert_eq!(code, "other"),
        other => panic!("expected Declined(other), got {other:?}"),
    }

    for status in [400, 401, 403, 404, 409, 422] {
        let response = ResponseTemplate::new(status)
            .set_body_json(json!({ "error": { "code": "card_declined" } }));
        let result = charge_against(response).await;
        assert!(is_transient(&result), "{status} -> {result:?}");
    }
    let redirect =
        ResponseTemplate::new(302).insert_header("Location", "http://127.0.0.1:1/elsewhere");
    assert!(is_transient(&charge_against(redirect).await));
}

#[tokio::test]
async fn outages_unusable_successes_timeouts_and_broken_connections_are_all_transient() {
    for status in [408, 429, 500, 503] {
        let result = charge_against(ResponseTemplate::new(status)).await;
        assert!(is_transient(&result), "{status} -> {result:?}");
    }
    let unusable = [
        ResponseTemplate::new(201).set_body_string("not json"),
        ResponseTemplate::new(201).set_body_json(json!({})),
        ResponseTemplate::new(201).set_body_json(json!({ "id": "  " })),
        ResponseTemplate::new(202).set_body_json(json!({ "id": "ch_late" })),
        ResponseTemplate::new(204),
    ];
    for response in unusable {
        let result = charge_against(response).await;
        assert!(is_transient(&result), "{result:?}");
    }

    let slow = provider(
        "/v1/charges",
        ResponseTemplate::new(201)
            .set_body_json(json!({ "id": "ch_slow" }))
            .set_delay(Duration::from_secs(3)),
    )
    .await;
    let gateway = payment_gateway(&slow.uri(), Duration::from_millis(300));
    let request = charge_request();
    for _ in 0..2 {
        let started = Instant::now();
        let result = gateway.charge(request.clone()).await;
        assert!(is_transient(&result), "{result:?}");
        assert!(started.elapsed() < Duration::from_secs(2));
    }
    let received = slow.received_requests().await.unwrap();
    assert_eq!(received.len(), 2);
    assert!(received
        .iter()
        .all(|r| header(r, "idempotency-key") == request.idempotency_key));

    for reply in [
        &b""[..],
        &b"\x00\x01garbage\xff"[..],
        &b"HTTP/1.1 200 OK\r\nContent-Le"[..],
    ] {
        let base = misbehaving_server(reply).await;
        let result = payment_gateway(&base, Duration::from_secs(2))
            .charge(charge_request())
            .await;
        assert!(is_transient(&result), "{reply:?} -> {result:?}");
    }
    let refused = payment_gateway("http://127.0.0.1:1", Duration::from_secs(2))
        .charge(charge_request())
        .await;
    assert!(is_transient(&refused));
}

#[tokio::test]
async fn an_email_carries_the_event_id_as_its_key_and_any_failure_or_timeout_is_an_error() {
    let server = provider("/v1/emails", ResponseTemplate::new(202)).await;
    let email = dunning_email();
    let key = email.idempotency_key.to_string();
    let user = email.to_user_id.to_string();

    email_gateway(&server.uri(), Duration::from_secs(2))
        .send(email)
        .await
        .unwrap();

    let received = server.received_requests().await.unwrap();
    assert_eq!(received.len(), 1);
    assert_eq!(header(&received[0], "idempotency-key"), key);
    assert_eq!(header(&received[0], "authorization"), "Bearer test-key");
    let body: Value = serde_json::from_slice(&received[0].body).unwrap();
    assert_eq!(body["to_user_id"], user);
    assert_eq!(body["template"], "dunning_card_declined");
    assert_eq!(body["period_end"], "2031-03-31");

    for response in [
        ResponseTemplate::new(400),
        ResponseTemplate::new(500),
        ResponseTemplate::new(200).set_delay(Duration::from_secs(3)),
    ] {
        let failing = provider("/v1/emails", response).await;
        let started = Instant::now();
        let result = email_gateway(&failing.uri(), Duration::from_millis(300))
            .send(dunning_email())
            .await;
        assert!(result.is_err(), "{result:?}");
        assert!(started.elapsed() < Duration::from_secs(2));
    }
}

struct SmtpStub {
    port: u16,
    transcript: Arc<Mutex<Vec<String>>>,
}

async fn smtp_stub(mail_reply: &'static str, rcpt_reply: &'static str) -> SmtpStub {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let transcript = Arc::new(Mutex::new(Vec::new()));
    let lines = transcript.clone();
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            let lines = lines.clone();
            tokio::spawn(async move {
                let (read, mut write) = socket.into_split();
                let mut read = BufReader::new(read).lines();
                write.write_all(b"220 stub ESMTP\r\n").await.unwrap();
                let mut in_data = false;
                while let Ok(Some(line)) = read.next_line().await {
                    lines.lock().unwrap().push(line.clone());
                    if in_data {
                        if line == "." {
                            in_data = false;
                            write.write_all(b"250 queued\r\n").await.unwrap();
                        }
                        continue;
                    }
                    let command = line.to_ascii_uppercase();
                    let reply = if command.starts_with("MAIL FROM") {
                        mail_reply
                    } else if command.starts_with("RCPT TO") {
                        rcpt_reply
                    } else if command == "DATA" {
                        in_data = true;
                        "354 go ahead"
                    } else if command == "QUIT" {
                        let _ = write.write_all(b"221 bye\r\n").await;
                        break;
                    } else {
                        "250 stub"
                    };
                    write
                        .write_all(format!("{reply}\r\n").as_bytes())
                        .await
                        .unwrap();
                }
            });
        }
    });
    SmtpStub { port, transcript }
}

async fn silent_smtp_server() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        let mut held = Vec::new();
        while let Ok((socket, _)) = listener.accept().await {
            held.push(socket);
        }
    });
    port
}

fn mailer(port: u16, timeout: Duration) -> SmtpMailer {
    SmtpMailer::new(SmtpSettings {
        host: "127.0.0.1".to_string(),
        port,
        tls: SmtpTls::None,
        credentials: None,
        from: "tickets@example.test".to_string(),
        timeout,
    })
    .unwrap()
}

fn reschedule_email() -> OutgoingEmail {
    let (subject, body) = RescheduleNotice {
        name: "Gala Night".to_string(),
        venue: "Main Hall".to_string(),
        old_starts_at: Utc.with_ymd_and_hms(2031, 5, 1, 19, 0, 0).unwrap(),
        old_ends_at: Utc.with_ymd_and_hms(2031, 5, 1, 22, 0, 0).unwrap(),
        new_starts_at: Utc.with_ymd_and_hms(2031, 6, 2, 20, 15, 0).unwrap(),
        new_ends_at: Utc.with_ymd_and_hms(2031, 6, 2, 23, 0, 0).unwrap(),
    }
    .render();
    OutgoingEmail {
        id: Uuid::new_v4(),
        kind: EmailKind::EventRescheduled,
        to: "fan@example.test".to_string(),
        subject,
        body,
    }
}

#[tokio::test]
async fn an_accepted_smtp_delivery_carries_the_envelope_subject_and_new_dates() {
    let stub = smtp_stub("250 sender ok", "250 recipient ok").await;

    let delivery = mailer(stub.port, Duration::from_secs(5))
        .send(&reschedule_email())
        .await;

    assert_eq!(delivery, Ok(Delivery::Sent));
    let transcript = stub.transcript.lock().unwrap().clone();
    assert!(transcript.contains(&"MAIL FROM:<tickets@example.test>".to_string()));
    assert!(transcript.contains(&"RCPT TO:<fan@example.test>".to_string()));
    assert!(transcript.contains(&"Subject: New dates for Gala Night".to_string()));
    assert!(transcript.contains(&"Content-Type: text/plain; charset=utf-8".to_string()));
    assert!(
        transcript.contains(&"New dates: 2031-06-02 20:15 UTC to 2031-06-02 23:00 UTC".to_string())
    );
}

#[tokio::test]
async fn smtp_busy_replies_timeouts_and_refused_connections_are_transient_and_a_rejection_is_permanent(
) {
    let busy = smtp_stub("421 try again later", "250 recipient ok").await;
    let result = mailer(busy.port, Duration::from_secs(5))
        .send(&reschedule_email())
        .await;
    assert_eq!(
        result,
        Err(MailError::Transient("smtp reply 421".to_string()))
    );

    let rejecting = smtp_stub("250 sender ok", "550 no such user").await;
    let result = mailer(rejecting.port, Duration::from_secs(5))
        .send(&reschedule_email())
        .await;
    assert_eq!(
        result,
        Err(MailError::Permanent("smtp reply 550".to_string()))
    );

    let silent = silent_smtp_server().await;
    let started = Instant::now();
    let result = mailer(silent, Duration::from_millis(300))
        .send(&reschedule_email())
        .await;
    assert!(matches!(result, Err(MailError::Transient(_))), "{result:?}");
    assert!(started.elapsed() < Duration::from_secs(2));

    let result = mailer(1, Duration::from_secs(2))
        .send(&reschedule_email())
        .await;
    assert!(matches!(result, Err(MailError::Transient(_))), "{result:?}");
}
