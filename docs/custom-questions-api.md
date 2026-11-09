# Custom questions API

- `GET /api/custom-questions` returns public questions; with a valid browser identity token it returns that player's own editable questions, including answer keys.
- `POST /api/custom-questions` creates an owned question.
- `PUT /api/custom-questions/:uuid` updates only a question owned by the authenticated player.
- `DELETE /api/custom-questions/:uuid` deletes only a question owned by the authenticated player.

Validation is server-side: category, prompt, exactly four non-empty answer choices, answer index, and explanation length are constrained. Public reads omit correct-answer indices and explanations. This API stores question content; integration into live game selection and import/export UI remains a later migration step.
