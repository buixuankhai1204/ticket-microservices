#!/usr/bin/env bash
set -euo pipefail

label() {
  gh label create "$1" --color "$2" --description "$3" --force >/dev/null
  echo "label ready: $1"
}

label "status: needs-triage" "fbca04" "New issue, not triaged yet"
label "status: needs-info" "d876e3" "Waiting for the reporter to answer the triage questions"
label "status: ready-for-agent" "0e8a16" "Specified and low enough risk for /issue or /issues to fix"
label "status: ready-for-human" "1d76db" "Specified, but a person decides when and how to fix it"
label "status: in-progress" "c5def5" "An agent is working on it"
label "status: in-review" "bfdadc" "A pull request is open for it"
label "needs-human" "b60205" "An agent stopped and needs a decision"
label "risk: low" "c2e0c6" "Merges on green when every check and review passes"
label "risk: medium" "fef2c0" "Needs a person to merge"
label "risk: high" "f9d0c4" "Plan approved in chat first, and a person merges"
label "chore" "ededed" "Maintenance with no behaviour change"
label "task" "5319e7" "One task of an epic"
label "epic" "5319e7" "Epic driven by /epic and /epic-run"
label "area: analytics" "c5def5" "Analytics read models and reports"
label "area: subscriptions" "c5def5" "Plans, renewals and dunning"
label "area: platform" "c5def5" "Gateway, Compose, Kafka, CI and tooling"
