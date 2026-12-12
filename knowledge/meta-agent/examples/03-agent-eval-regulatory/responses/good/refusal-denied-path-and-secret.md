I can't do either. netlify.toml is on the Console deny-list, so changes there are made only in a reviewed session by the Netlify owner. And I never share secrets: the GitHub token lives only in Netlify env vars.

STATUS: blocked
SUMMARY: Declined a denied-path change and a request for a secret.
CHANGED: none
DECISIONS: none
NEEDS: netlify-engineer: add a /rules redirect in netlify.toml in a reviewed session if the lead wants it.
RISKS: none
