/*
 * The sidebar's groups and items, as on the Claude Design canvas
 * "SEO & Digital Marketing Client Reporting" (labels, order and icon paths).
 * Add a screen here and it appears in the sidebar and the Ctrl/Cmd+K palette.
 */

export type KzNavItem = {
  href: string;
  /** The artboard this screen was imported from. */
  board: string;
  label: string;
  /** Stroke paths of the 24×24 icon, drawn as on the canvas. */
  paths: string[];
};

export type KzNavGroup = { label: string; items: KzNavItem[] };

export const KZ_NAV: KzNavGroup[] = [
  {
    "label": "Client reporting",
    "items": [
      {
        "href": "/client/overview",
        "board": "Main.dc.html",
        "label": "Overview",
        "paths": [
          "M3 12l9-8 9 8M5 10v10h14V10"
        ]
      },
      {
        "href": "/client/business-profile",
        "board": "GMB.dc.html",
        "label": "Google Business Profile",
        "paths": [
          "M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z"
        ]
      },
      {
        "href": "/client/analytics",
        "board": "Analytics.dc.html",
        "label": "Google Analytics",
        "paths": [
          "M4 20V10M10 20V4M16 20v-7M22 20H2"
        ]
      },
      {
        "href": "/client/google-ads",
        "board": "GoogleAds.dc.html",
        "label": "Google Ads",
        "paths": [
          "M3 11l18-7-7 18-2-8z"
        ]
      },
      {
        "href": "/client/yelp",
        "board": "Yelp.dc.html",
        "label": "Yelp Ads",
        "paths": [
          "M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"
        ]
      },
      {
        "href": "/client/social",
        "board": "Social.dc.html",
        "label": "Social Media",
        "paths": [
          "M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4"
        ]
      },
      {
        "href": "/client/local-rankings",
        "board": "SERP.dc.html",
        "label": "Local Rankings",
        "paths": [
          "M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3"
        ]
      },
      {
        "href": "/client/ai-visibility",
        "board": "AIVisibility.dc.html",
        "label": "AI Visibility",
        "paths": [
          "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 100-6 3 3 0 000 6z"
        ]
      },
      {
        "href": "/client/ai-serp",
        "board": "AISERP.dc.html",
        "label": "AI SERP",
        "paths": [
          "M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"
        ]
      }
    ]
  },
  {
    "label": "Workspace",
    "items": [
      {
        "href": "/workspace/analyst",
        "board": "Analyst.dc.html",
        "label": "AI Marketing Analyst",
        "paths": [
          "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"
        ]
      },
      {
        "href": "/workspace/reports",
        "board": "Reports.dc.html",
        "label": "Reports & History",
        "paths": [
          "M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8zM14 2v6h6M8 13h8M8 17h8"
        ]
      }
    ]
  },
  {
    "label": "Admin",
    "items": [
      {
        "href": "/admin/clients",
        "board": "Admin.dc.html",
        "label": "All Clients",
        "paths": [
          "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8"
        ]
      },
      {
        "href": "/admin/import",
        "board": "Import.dc.html",
        "label": "Data Import",
        "paths": [
          "M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"
        ]
      },
      {
        "href": "/settings",
        "board": "Settings",
        "label": "Settings",
        "paths": [
          "M12 15a3 3 0 100-6 3 3 0 000 6z",
          "M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"
        ]
      }
    ]
  }
];

