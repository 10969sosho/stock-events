# Stock events

A shop may resend inventory updates when a connection drops after commit.
This TypeScript sample uses SQLite to return the original receipt without
applying a change twice. All examples use synthetic data. Developed with AI assistance.

Run offline with Node 24.12+ or 26, without npm dependencies.

    node --test stock.test.ts

With the base image cached, run in a container with networking disabled.

    docker build -t stock-events .
    docker run --rm --network none stock-events

For example, receive five boxes of tea with event A, sell two with B, then
retry A. Receipts are [5, 3, 5] and the current stock is 3. Returning the
current quantity on retry would break clients reconciling the first receipt.

A store owns its event IDs across all SKUs. Reusing an ID with a different
quantity or SKU rejects the whole batch. Quantities are signed nonzero safe
integers. Every intermediate balance must stay nonnegative and safe.
A rejected batch leaves no new receipts, so a corrected batch can be retried.

SQLite serializes writers to one local file. A busy writer can time out after
three seconds. Retry the same event IDs. Receipts grow indefinitely because
deleting them would allow late deliveries to change stock again. This is a
library example, with no network endpoint or authentication layer.
