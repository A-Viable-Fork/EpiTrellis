// SPDX-License-Identifier: AGPL-3.0-only
// A Worker script that fails as it loads, for test-sandbox-runner.mjs section [7].
"use strict";
throw new Error("broken on purpose");
