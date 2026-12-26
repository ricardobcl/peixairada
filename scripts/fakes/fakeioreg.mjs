#!/usr/bin/env node
// A fake ioreg for every test server (2026-12-26): somebody is at the Mac, idle for nothing. The real one had a test
// that moves the clock wait on whoever was, or was not, at this Mac. A test of an idle one names its own (IOREG_BIN).
process.stdout.write('  |   "HIDIdleTime" = 0\n');
