# Contributing

## Branch naming

`feature/<NN>_<short-slug>`, where `<NN>` is the zero-padded GitHub issue number the work addresses:

```
feature/01_bot-group-chat-support
```

Use the same shape for bug fixes: `fix/<NN>_<short-slug>`. If there is no issue, drop the number: `feature/<short-slug>`.

## Pull requests

- One PR per issue, opened against `main`, and referencing the issue (`Fixes #1`).
- Keep the plugin readable: `enter-swap/plugin.js` is meant to be short enough that a user can read it before installing it.
- Update `README.md` when behavior or the DOM contracts the plugin relies on change.
