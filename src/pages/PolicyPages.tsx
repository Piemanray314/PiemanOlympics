function PolicyContact() {
  return <p>Pieman Olympics is operated by Piemanray314 from Georgia, USA. For privacy questions or requests, email <a href="mailto:privacy@piemanray314.com">privacy@piemanray314.com</a>.</p>
}

export function PrivacyPage() {
  return <article className="page-intro policy-page">
    <h1>Privacy Policy</h1>
    <p className="muted">Draft for review - Not yet effective</p>
    <PolicyContact />
    <section>
      <h2>Guest play and Discord accounts</h2>
      <p>You can play without signing in. Personal records stay in your browser’s local storage. Clearing that storage removes them. Signing in does not import local records into global leaderboards.</p>
      <p>Discord sign-in requests only the identify permission. We store your Discord user ID, cached display name and avatar, and an internal player ID. We do not request your email, servers or friends list. Discord access tokens are used temporarily on the server and are not saved in the player database. We do not ask for age or birthdate during sign-up. Discord OAuth does not verify age.</p>
    </section>
    <section>
      <h2>Children’s privacy</h2>
      <p>Pieman Olympics is a general-audience skill-game website intended primarily for teenagers and young adults. It is not directed toward children under 13, and we do not knowingly maintain online accounts for them. Guest gameplay remains available without an account.</p>
      <p>Parents or guardians who believe a child under 13 has an account may contact <a href="mailto:privacy@piemanray314.com">privacy@piemanray314.com</a>. Please provide the profile link or enough information to identify the account; do not send identity documents or a full birthdate. If we learn that an account belongs to a child under 13, we will disable online participation and promptly delete the associated live account information. The limited backup retention described below also applies.</p>
    </section>
    <section>
      <h2>Public profiles, scores and moderation</h2>
      <p>Profiles and global leaderboards are public. When online submissions are enabled, eligible completed runs submit automatically while signed in unless you turn this off in Profile. Eligibility is shown before each run. Public entries show your profile, points, server acceptance time and applicable Impure information.</p>
      <p>We store scores, game and difficulty identifiers, scoring versions, validation/run information, submission receipts, account settings and internal moderation records. These support leaderboards, validation and moderation. Internal moderation flags are not public. Pending, rejected and hidden submissions are excluded from public leaderboards. Validation cannot prove honest play.</p>
    </section>
    <section>
      <h2>Sessions and hosting</h2>
      <p>Essential session and OAuth cookies support authentication and security. Session tokens are stored as hashes. Sessions expire after seven days or 24 hours without activity. Temporary rate counters use a player ID or a hash of the connecting IP address.</p>
      <p>Cloudflare hosts the site and database and processes network information and operational logs needed to provide and protect the service, including for guests. Discord provides authentication and avatar images. See the <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare Privacy Policy</a> and <a href="https://discord.com/privacy">Discord Privacy Policy</a>.</p>
    </section>
    <section>
      <h2>Contact requests</h2>
      <p>Messages to our contact address are forwarded by Cloudflare Email Routing to Gmail and used to handle privacy and moderation requests. See the <a href="https://policies.google.com/privacy">Google Privacy Policy</a>.</p>
      <p>We generally retain correspondence relating to privacy and moderation requests for up to 12 months after resolution, unless a longer period is reasonably necessary for an ongoing dispute, security investigation, or legal obligation. We review and delete these messages manually.</p>
    </section>
    <section>
      <h2>Retention and deletion</h2>
      <p>Profiles, scores and related moderation records have no automatic time-based expiry and remain until account deletion. Expired sessions, OAuth transactions, run tickets and rate counters are scheduled for hourly cleanup. Turning automatic submission off does not delete earlier scores.</p>
      <p>Reauthenticate in Profile and choose Delete online account to remove your live profile, linked identities, sessions, scores and associated personal moderation data. Browser records remain in your browser. Parents or guardians can report an underage account through the contact address without requiring the child to sign in again.</p>
      <p>Deleted information may remain in Cloudflare’s database backups for up to seven days. Saved Worker logs are retained for up to three days. We keep a limited record of the deleted account’s internal ID and deletion date for 31 days, then schedule it for cleanup. This helps prevent deleted accounts from returning when recovering from a backup. Our documented manual recovery procedure requires deleted accounts to be removed again before service resumes.</p>
    </section>
    <p>You can manage automatic submission, sign out and delete your account in <a href="#profile">Profile</a>. For other privacy questions or requests, use the contact address above.</p>
    <a href="#terms">Read the Terms of Service</a>
  </article>
}

export function TermsPage() {
  return <article className="page-intro policy-page">
    <h1>Terms of Service</h1>
    <p className="muted">Draft for review - Not yet effective</p>
    <PolicyContact />
    <section>
      <h2>Accounts and guest play</h2>
      <p>Online accounts require users to meet <a href="https://discord.com/terms">Discord’s applicable minimum age requirements</a>: at least 13 years old and any higher minimum required by the laws in their country. Discord sign-in does not constitute verified proof of age. Guest gameplay does not require an account.</p>
    </section>
    <section>
      <h2>Fair play and acceptable use</h2>
      <p>Play fairly. Do not fabricate scores, automate gameplay for online submissions, alter results, exploit submission checks or impersonate another player. Do not attempt unauthorized access, interfere with the service, evade rate limits or use the service to harass others.</p>
      <p>Online scores are client-reported and may be reviewed. Validation does not certify honest play. Keep your Discord account secure.</p>
    </section>
    <section>
      <h2>Moderation and account controls</h2>
      <p>Moderators may approve, reject or hide scores, suppress public profiles, and suspend online participation for cheating, abuse or account ineligibility. Accounts may be deleted when necessary, including when we learn that an account belongs to a child under 13.</p>
      <p>You can turn automatic submissions off or delete your account in <a href="#profile">Profile</a>. Suspended players retain access to account deletion; guest gameplay remains available. Data handling is described in the <a href="#privacy">Privacy Policy</a>. For moderation questions, review requests or reports of underage accounts, email <a href="mailto:privacy@piemanray314.com">privacy@piemanray314.com</a>.</p>
    </section>
  </article>
}
