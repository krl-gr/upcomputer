# Up.computer docs

[Getting started](user/getting-started.md) · [Install and sign in](user/install.md) · [First launch and setup](user/welcome-page.md) · [Connect a phone or another computer](user/remote-access.md) · [All user guides](user/README.md#documentation-index) · [FAQ](user/faq.md)

## Tasks, workers, bots and automations

- [Tasks and the planner](user/tasks.md): statuses, tags, your own tasks and your days.
- [Workers](user/workers.md): agents that do tasks in the background, and how to talk to a run.
- [Bots](user/bots.md): one permanent chat with its own memory.
- [Automations](user/automations.md): tasks created on a schedule.
- [Artifacts](user/artifacts.md): pages and documents your bots keep up to date.

## Working on Up.computer

[Development](operations/00_development.md) · [Dev container](operations/01_devcontainer.md) · [Contributing](../CONTRIBUTING.md) · [Documentation policy](../AGENTS.md#documentation)

### Internals

- [Architecture](internals/01_architecture.md) · [Effect](internals/02_effect-services.md) · [Providers](internals/03_providers.md) · [Scripts](internals/17_scripts.md)
- [Auth](internals/04_environment-auth.md) · [Remote](internals/05_remote.md) · [Connect](internals/06_t3-connect.md) · [Updates](internals/07_server-updates.md) · [Analytics](internals/08_product-analytics.md)
- [Connection runtime](internals/09_connection-runtime.md) · [Web](internals/10_web-ui.md) · [Mobile](internals/11_mobile-layout.md) · [Translation](internals/14_i18n.md) · [Client parity](internals/18_client-parity.md)
- [Testing](internals/15_testing.md) · [Performance](internals/16_performance-regressions.md)

### More internals

- [Product flags](./internals/product-flags.md)
- [Branding](./branding.md)
- [Up.computer's analytics events](./internals/product-analytics.md)
- [Adding a provider](./internals/adding-a-provider.md)
- [Instruction updates](./internals/instruction-updates.md)

### Runbooks

Upstream's: [Connect setup](operations/02_connect-setup.md) · [Release](operations/03_release.md) · [Server diagnostics](operations/04_observability.md) · [Relay diagnostics](operations/05_relay-observability.md)

Up.computer's:

- [Upstream sync](operations/upstream-sync.md)
- [UpComputer Connect setup](operations/upcomputer-connect-setup.md)
- [Up.computer release](operations/release.md)
- [Phone app beta builds](operations/upcomputer-mobile-beta.md)

### User guides for features Up.computer hides

These pages describe upstream features that the Up.computer build does not show (see
[product flags](internals/product-flags.md)). They stay so upstream syncs stay cheap.

- [Home Screen widgets](user/home-screen-widgets.md): needs the `home_widgets` server flag, and
  our phone app cannot place the widgets yet.
