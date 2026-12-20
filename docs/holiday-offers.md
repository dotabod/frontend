# Stripe holiday offers

Dotabod can automatically apply one existing Stripe promotion code to new Pro subscriptions. It creates no coupons. Leaving the configuration unset keeps the feature off.

## Set up a campaign

1. In the Stripe account and mode used for Checkout, choose an active promotion code with **first-time customers only** enabled. Use a percentage or USD coupon, no minimum spend and no customer binding. Restrict the coupon to the intended recurring Pro products. Set redemption caps and an expiry in Stripe.
2. Test the exact prices and coupon in Stripe test mode through the **first paying invoice**. New subscribers keep their 14-day trial. Stripe controls the amount, duration and redemption count. A zero-dollar trial invoice does not prove the next invoice will be discounted. Check one-time coupons and any duration that might expire during the trial before advertising savings.
3. Configure these server environment variables in the same deployment. Replace the example values with your existing code and accurate public copy. Reload the server configuration.

```dotenv
STRIPE_HOLIDAY_PROMOTION_CODE_ID=promo_ExampleOnly
STRIPE_HOLIDAY_CODE=WINTER26
STRIPE_HOLIDAY_LABEL="Winter welcome"
STRIPE_HOLIDAY_STARTS_AT=2026-12-20T00:00:00Z
STRIPE_HOLIDAY_ENDS_AT=2027-01-01T00:00:00Z
STRIPE_HOLIDAY_PERIODS=monthly,annual
```

Use UTC timestamps with a trailing `Z`. The start is inclusive. The end is exclusive and is shortened by any earlier Stripe expiry or coupon redemption deadline. Only `STRIPE_HOLIDAY_PERIODS` is optional. It defaults to both periods and accepts either or both without duplicates. Use 1–64 letters or digits for the code and up to 100 characters of plain text for the label. The label is public and does not set the discount. Missing or invalid settings disable automatic application.

## Eligibility and limits

- Signed-out visitors see a conditional preview. Signed-in accounts need an email, no Dotabod subscription history of any kind and no previous Stripe subscription. Ambiguous email matches, other customer owners, nonzero balances, prior invoices or payment intents, grace periods and impersonation are excluded. Existing plans, upgrades, lifetime, gifts, PayPal and NOWPayments receive no automatic discount.
- `GET /api/stripe/holiday-offer` returns `{ offer: null }` or a public `HolidayOfferResponse` with code, label, provider, UTC dates and eligible periods. Only anonymous previews are cached, for up to 60 seconds per worker. Checkout always checks the current offer independently.
- Send `expectHolidayOffer: true` on a card checkout that displayed an eligible offer. If the offer is gone or Stripe rejects or omits the discount, checkout stops with HTTP 409 and `HOLIDAY_OFFER_UNAVAILABLE`. Refresh the offer and let the buyer review the price before trying again. There is no full-price retry.
- Other Stripe sessions retain manual code entry. Stripe alone enforces manual redemptions, including on other products or existing sessions. Match the Stripe product restrictions and expiry to the campaign, and avoid enabling the code early. Dotabod’s window governs new checkout sessions.

## Roll back

Remove `STRIPE_HOLIDAY_PROMOTION_CODE_ID` and reload the server configuration. Deactivate the code in Stripe to stop manual redemption as well. Check already-open sessions separately. Removing the configuration leaves previously redeemed discounts and existing subscriptions unchanged.
