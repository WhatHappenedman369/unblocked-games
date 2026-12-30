/*
 * Break Time Arcade — site settings.
 *
 * Ads are OFF by default. When you are ready to show ads, add your ad
 * publisher details below and set "enabled" to true. See MONETIZATION.md.
 * Never put private API keys or passwords in this file — it is public.
 */
window.BREAK_TIME_CONFIG = {
  ads: {
    enabled: false,
    provider: "adsense",
    client: "", // Example: "ca-pub-1234567890123456"
    slots: {
      top: "", // Ad unit ID for the banner between the intro and the games
      footer: "" // Ad unit ID for the banner above the footer
    }
  }
};
