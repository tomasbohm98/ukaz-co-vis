# Automated tests

Tests should cover:
- room creation, joining and reconnecting;
- host and player permissions;
- quiz answer collection and round transitions;
- every supported game mode;
- deadlines and timer expiry;
- scoring, penalties and tie-breakers;
- private data filtering;
- malformed input, rate limiting and abuse cases.

Run tests against local test doubles or a staging Worker before production deployment.
