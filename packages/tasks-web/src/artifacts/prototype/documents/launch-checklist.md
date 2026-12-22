Everything that must be true before the update goes out. The release manager keeps this list current.

### Before the build

- [x] Release notes reviewed
- [x] Upstream sync merged and tested
- [ ] Screenshots on the site refreshed
- [ ] Phone build approved for testers

### On release day

1. Start the build at 09:00 and wait for the smoke tests.
2. Install the update on a clean Mac and open an old chat.
3. Publish the notes, then the build.

> Hold the release if an old chat opens slower than one second.

| Check              | Owner           | State   |
| ------------------ | --------------- | ------- |
| Update from 0.0.46 | Release manager | Passed  |
| Fresh install      | Release manager | Passed  |
| Pairing a phone    | You             | Waiting |
