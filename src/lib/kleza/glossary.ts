/**
 * Plain-language explanations, for readers who are not marketers: what each
 * screen shows, and what each figure means and which way is good. The screen
 * header shows its line under the title; each KPI card shows its figure's on
 * the ⓘ beside its name.
 */

/** What a screen is for, by its title. */
export const SCREEN_HELP: Record<string, string> = {
  Overview: 'The month at a glance: the most important number from each source, compared with the month before. Start here.',
  'Google Business Profile':
    'The business’s listing on Google Search and Google Maps: how many people called, visited the website or asked for directions straight from Google.',
  'Google Analytics': 'Visitors to the website: how many came, where they came from (Google search, ads, social media, typing the address) and how long they stayed.',
  'Google Ads': 'The paid ads on Google: how often they showed, how many people clicked or called, and what that cost.',
  'Yelp Ads': 'The paid ads on Yelp: how many people saw them, clicked, called or sent a message, and what that cost.',
  'Social Media': 'Facebook and Instagram (and other platforms in the monthly workbook): who saw the posts, who liked, commented or shared, and new followers.',
  'Local Rankings':
    'Where the business shows up in Google search results for the words customers type, in each city. Position 1 is the top of the page, so a lower number is better.',
  'AI Visibility': 'Whether AI assistants such as ChatGPT, Gemini and Google’s AI answers mention or recommend the business when people ask them questions.',
  'All Clients': 'Every client side by side for the month, to spot who is doing well and who needs attention.',
  'Data Import': 'Add figures that cannot be read automatically: upload the monthly workbook, or type in Yelp and Business Profile numbers.',
  'Reports & History': 'Build a client’s monthly report from these figures, download it as a PDF or email it, and see the reports already sent.',
};

/** What a figure means, by metric key. "Higher is better" unless it says otherwise. */
const METRIC_HELP: Record<string, string> = {
  // Website (Google Analytics)
  users: 'People who visited the website. Someone who comes back several times in the month counts once. Higher is better.',
  newUsers: 'Visitors who came to the website for the first time. Higher is better.',
  sessions: 'Visits to the website. One person visiting three times counts as three visits. Higher is better.',
  pageviews: 'Pages opened on the website, counting every page of every visit. Higher is better.',
  bounce: 'Share of visits where the person left without doing anything (no second page, no click, under 10 seconds). Lower is better.',
  engagement: 'Share of visits where the person stayed, opened another page or took an action. It is 100% minus the bounce rate. Higher is better.',
  avgSession: 'How long a visit lasts on average. Longer usually means people found what they wanted.',
  organic: 'Visits from Google (or Bing) search results that were not paid for. Higher is better.',
  paid: 'Visits from paid ads. These follow the ad budget.',
  direct: 'Visits from people who typed the website address or used a bookmark. Higher is better.',
  socialSessions: 'Visits that came from social media such as Facebook or Instagram. Higher is better.',
  // Google Ads
  impressions: 'How many times the ads were shown to someone. Higher is better.',
  clicks: 'How many times someone clicked an ad. Higher is better.',
  ctr: 'Out of every 100 times an ad was shown, how many got a click. Higher means the ad interests people. Higher is better.',
  cpc: 'What one click on an ad costs on average. Lower is better.',
  spend: 'Money spent on the ads this month. This follows the budget, so it is neither good nor bad on its own.',
  conversions: 'Valuable actions from the ads, such as a form sent or a call made. Higher is better.',
  cpa: 'What one conversion (a form or a call) costs on average: spend divided by conversions. Lower is better.',
  adsCalls: 'Phone calls made straight from the ads. Higher is better.',
  // Rankings
  position:
    'Where the website comes up in Google results, on average, over the searches where it is found. 1 is the first result and Google shows 10 a page, so 8 is page 1, 8th and 13 is page 2, 3rd. Lower is better: going from 12 to 8 is a climb.',
  avg: 'Where the website comes up in Google results, on average, over the searches it ranks for. 1 is the first result and Google shows 10 a page, so 13 is page 2, 3rd. Lower is better.',
  top3: 'Searches where the website is one of the first 3 Google results, the ones most people click. Higher is better.',
  top10: 'Searches where the website is on the first page of Google (positions 1 to 10). Few people look past page 1, so higher is better.',
  serpTop3: 'Of the city keywords searched, how many have the website as one of the first 3 Google results, the ones most people click. Higher is better.',
  serpTop10: 'Of the city keywords searched, how many have the website on the first page of Google (positions 1 to 10). Few people look past page 1, so higher is better.',
  serpFound: 'Of the city keywords searched, how many have the website anywhere in the first 30 results (pages 1 to 3 of Google). The rest are further down or not there. Higher is better.',
  // Social
  socialEng: 'Likes, comments, shares, saves and clicks on the Facebook and Instagram posts. Higher is better.',
  socialViews: 'How many times the posts and pages were seen on Facebook and Instagram. Higher is better.',
  igReach: 'Different people who saw the Instagram account’s posts this month. Higher is better.',
  fbNewFollows: 'People who started following the Facebook Page this month. Not the total: someone who unfollowed is not taken off here. Higher is better.',
  socialVisits: 'Times someone opened the Facebook Page or the Instagram profile. Higher is better.',
  // Yelp
  yelpLeads: 'Messages or quote requests sent to the business through Yelp. Higher is better.',
  yelpCalls: 'Phone calls made from the Yelp listing or ads. Higher is better.',
  yelpClicks: 'Clicks on the Yelp ads. Higher is better.',
  yelpImpr: 'How many times the Yelp ads were shown. Higher is better.',
  yelpCpc: 'What one click on a Yelp ad costs on average. Lower is better.',
  yelpSpend: 'Money spent on Yelp ads this month. This follows the budget, so it is neither good nor bad on its own.',
  yelpAvgCall: 'How long calls from Yelp lasted on average. Longer calls usually mean real enquiries.',
  yelpCpl: 'What one Yelp lead (message or call request) costs on average: spend divided by leads. Lower is better.',
  // Business Profile
  gbpCalls: 'Phone calls made by tapping “Call” on the Google listing. Higher is better.',
  gbpVisits: 'Clicks from the Google listing to the website. Higher is better.',
  gbpDirections: 'People who asked Google Maps for directions to the business. Higher is better.',
  gbpViews: 'How many times the Google listing was seen on Search and Maps. Higher is better.',
  gbpActions: 'Calls, website clicks and direction requests from the Google listing, added together. Higher is better.',
};

/** Workbook platform figures carry the platform in their key: `xEng`, `linkedinReach`, `tiktokFollowers`. */
const PLATFORM_SUFFIX: [RegExp, string][] = [
  [/Eng$/, 'Likes, comments, shares and clicks on this platform’s posts. Higher is better.'],
  [/Reach$/, 'How many people saw this platform’s posts (or how many times, where it counts impressions). Higher is better.'],
  [/Followers$/, 'People following the account at the end of the month. Higher is better.'],
];

/** The plain explanation of a figure, when there is one. */
export function metricHelp(key: string): string | undefined {
  return METRIC_HELP[key] ?? PLATFORM_SUFFIX.find(([pattern]) => pattern.test(key))?.[1];
}
