# Security Specification — NDH Storefront

## Data Invariants
1. Active products in `/products/{productId}` are publicly readable for browsing; only verified admins (`shwrchwl@gmail.com` or UID present in `/admins/{uid}`) may create, update, or delete products.
2. Every order in `/orders/{orderId}` belongs to a single verified Firebase Auth user (`userId == request.auth.uid`). Reading or listing orders is strictly restricted to the owning customer or a verified admin.
3. No client may create an order with an arbitrary status (must start as `confirmed`), a forged `userId`, or an unverified `email_verified: false` token.
4. `cod` orders must start with `paymentStatus: 'cod_pending'` and an empty `paymentRef`; `online` orders must carry a server-issued reference matching `^pay_ndh_[a-zA-Z0-9]+$`.
5. No raw card numbers (PAN) or CVV values are ever accepted, logged, or stored.
6. Non-admin customers may only cancel their own order while it is still `confirmed`, and cannot alter totals, items, payment method, payment status, or payment reference.
7. `/admins/{uid}` cannot be written by regular users (prevents self-assigned admin escalation).
8. Every timestamp on create/update must equal `request.time`; every document ID must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Order Create**: Signed-in user `alice` creates `/orders/ord1` with `userId: "bob"` -> DENIED.
2. **Unverified Admin Email Spoof**: User token with `email: "shwrchwl@gmail.com"` and `email_verified: false` reads `/orders` -> DENIED.
3. **Self-Assigned Admin**: Regular user writes `/admins/{ownUid}` with `{ role: "admin" }` -> DENIED.
4. **Shadow Field Injection on Order**: Order create includes extra key `discountOverride: 9999` -> DENIED (`hasOnly` check).
5. **Status Shortcutting on Create**: Customer creates order with `orderStatus: "delivered"` -> DENIED.
6. **Price Manipulation on Update**: Customer updates own order to set `total: 1` -> DENIED (immutable `total` & `affectedKeys`).
7. **Payment Forgery on Update**: Customer updates COD order to set `paymentStatus: "paid"` -> DENIED (`affectedKeys` & role check).
8. **Terminal State Violation**: Customer tries to cancel an order already in `shipped` state -> DENIED.
9. **PII Leak via Blanket List**: Signed-in non-admin runs unfiltered `list` on `/orders` -> DENIED (`resource.data.userId == request.auth.uid`).
10. **ID Poisoning**: Document created at `/products/` with 1,500-character ID -> DENIED (`isValidId`).
11. **Timestamp Forgery**: Order created with client-side timestamp instead of `request.time` -> DENIED.
12. **Oversized Array Exhaustion**: Order created with 50 line items -> DENIED (`items.size() <= 20`).

## Live Delivery GPS Invariants
9. `/drivers/{driverUid}` can only be created, updated, or deleted by verified admins. A driver may only `get` their own record; listing all drivers is admin-only.
10. `/deliveries/{deliveryId}` (`deliveryId == orderId`) may only be created or deleted by verified admins, and must start in `assigned` status.
11. Reading or listing `/deliveries/{deliveryId}` is strictly limited to the order's owning `customerUid`, the assigned `driverUid`, or a verified admin.
12. Assigned active drivers (`isDriver() && existing().driverUid == request.auth.uid`) may only update GPS telemetry fields (`lat`, `lng`, `accuracy`, `heading`, `speed`, `isSharing`, `status`, `note`, `updatedAt`) while `status != 'delivered'`. Customers may only update their own drop-off pin (`destLat`, `destLng`, `updatedAt`).
13. All latitude values must lie in `[-90, 90]`, longitude values in `[-180, 180]`, accuracy in `[0, 50000]`, heading in `[-1, 360]`, and speed in `[0, 200]`.

## GPS Adversarial Payloads
13. **Cross-Customer GPS Snooping**: Customer `alice` reads `/deliveries/order_bob` -> DENIED.
14. **Self-Authorized Driver**: Regular user writes `/drivers/{ownUid}` -> DENIED.
15. **Unassigned Rider Hijack**: Driver `r1` updates GPS on delivery assigned to `r2` -> DENIED.
16. **Invalid Coordinate Injection**: Driver sends `lat: 999, lng: -400` -> DENIED.
17. **Post-Delivery Tampering**: Driver tries to move pin after `status == 'delivered'` -> DENIED.
18. **Shadow Field Injection on Delivery**: Driver adds `fareOverride: 500` -> DENIED (`hasOnly`).
