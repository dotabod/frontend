import type { ReactElement } from 'react'

import { Container } from '@/components/container'
import HomepageShell from '@/components/Homepage/homepage-shell'
import type { NextPageWithLayout } from '@/pages/_app'

const sections = [
  {
    heading: 'WHAT INFORMATION DO WE COLLECT?',
    id: 'infocollect',
    text: (
      <>
        <h3 id='personalinfo'>Information you give us</h3>
        <ul className='list-inside list-disc'>
          <li>
            <strong>Support messages.</strong> What you write in chat or a contact form, and the
            email address you give us.
          </li>
          <li>
            <strong>Settings.</strong> Your Dotabod settings, including usernames you add for other
            services such as Last.fm, and the people you approve to manage your account.
          </li>
          <li>
            <strong>Purchases.</strong> Your plan, payment status, transaction IDs and any gift
            message. Stripe, PayPal or the crypto processor collects your card, bank or wallet
            details. We never receive full card numbers.
          </li>
        </ul>
        <h3>Information from Twitch</h3>
        <p>
          When you sign in, Twitch gives us your user ID, username, display name, email address and
          profile picture. If you connect your channel, we also get follower counts, stream status
          and title, moderators, VIPs, chat messages, polls and predictions, and access tokens that
          let Dotabod act on your channel within the permissions you approved.
        </p>
        <h3>Information from Dota 2 and Steam</h3>
        <p>
          If you install the Dota 2 integration, your game sends us live match data. This includes
          your Steam ID, hero, items, score and in-game chat. We also get match, rank and profile
          details from Steam and OpenDota.
        </p>
        <h3>Information about other people</h3>
        <p>
          Dotabod handles some information about people who do not have an account. This includes
          the Steam IDs, names, ranks and in-game chat of players in a streamer&apos;s match, the
          Twitch messages of viewers in a connected channel, and what is visible in Twitch clips we
          read to work out who is playing.
        </p>
        <h3>Information collected automatically</h3>
        <p>
          Our servers and hosting providers process your IP address, browser type and the pages you
          request. When something breaks, we receive an error report with technical details about
          your browser and what led to the error. We also measure how quickly some pages load.
        </p>
        <p>
          With your permission, we also collect analytics, recordings of the page around an error,
          and HubSpot visit history. Our{' '}
          <a href='https://dotabod.com/cookies' target='_blank' rel='noreferrer'>
            Cookie Policy
          </a>{' '}
          lists each cookie.
        </p>
        <h3 id='sensitiveinfo'>Sensitive information</h3>
        <p>
          We do not ask for information about your health, religion, politics, sexuality, ethnicity
          or similar topics. Some US states treat account credentials as sensitive. The only ones we
          hold are the Twitch access tokens described above, and we use them only to run Dotabod for
          you.
        </p>
      </>
    ),
  },
  {
    heading: 'HOW DO WE PROCESS YOUR INFORMATION?',
    id: 'infouse',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          We use your information to run Dotabod, take payments, help you, fix problems and keep the
          service safe. Analytics and marketing tracking happen only with your permission.
        </p>
        <ul className='list-inside list-disc'>
          <li>
            <strong>To run your account and Dotabod&apos;s features.</strong> This covers sign-in,
            the overlay, chat commands, predictions, match history and your public profile.
          </li>
          <li>
            <strong>To translate and moderate text.</strong> If translation is on, we translate
            in-game chat. We also check text for abuse before Dotabod posts or displays it.
          </li>
          <li>
            <strong>To take payments and manage subscriptions.</strong>
          </li>
          <li>
            <strong>To answer you.</strong> We keep a support contact for each account that has an
            email address, so we know who we are helping.
          </li>
          <li>
            <strong>To send service messages,</strong> such as billing notices and changes to our
            terms.
          </li>
          <li>
            <strong>To fix errors, prevent abuse and keep Dotabod secure.</strong>
          </li>
          <li>
            <strong>To learn how Dotabod is used,</strong> if you allow analytics.
          </li>
          <li>
            <strong>To see which pages lead people to contact us or subscribe,</strong> if you allow
            marketing.
          </li>
          <li>
            <strong>To meet legal obligations,</strong> such as tax records.
          </li>
        </ul>
        <h3>What is public</h3>
        <p>
          Dotabod shows each connected streamer a public page at dotabod.com with their Twitch name
          and picture, recent matches, heroes, cosmetics and enabled commands. The overlay and chat
          replies are visible to your viewers. If you do not want a public page, email{' '}
          <a href='mailto:privacy@dotabod.com'>privacy@dotabod.com</a>.
        </p>
        <h3>Automated decisions</h3>
        <p>
          We do not use your information to make automated decisions that have legal or similarly
          significant effects on you.
        </p>
      </>
    ),
  },
  {
    heading: 'WHAT LEGAL BASES DO WE RELY ON TO PROCESS YOUR INFORMATION?',
    id: 'legalbases',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          We only process your information when the law gives us a valid reason to.
        </p>
        <h3>If you are in the EEA, UK or Switzerland</h3>
        <div className='my-4 overflow-x-auto'>
          <table className='w-full text-start [&_td]:py-1.5 [&_td]:pe-4 [&_td]:align-top'>
            <thead>
              <tr>
                <th className='text-start'>What we do</th>
                <th className='text-start'>Legal basis</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Run your account, features, payments and the support you ask for</td>
                <td>Contract: we need it to provide what you signed up for</td>
              </tr>
              <tr>
                <td>
                  Security, abuse prevention, error reports, support contact records, and match data
                  about other players
                </td>
                <td>Legitimate interests: running a safe service that works</td>
              </tr>
              <tr>
                <td>Analytics, error recordings and marketing cookies</td>
                <td>Consent: off until you turn them on</td>
              </tr>
              <tr>
                <td>Support chat cookies</td>
                <td>Consent, or your request when you open the chat</td>
              </tr>
              <tr>
                <td>Tax and accounting records, and responses to lawful requests</td>
                <td>Legal obligation</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          You can object to anything we do on the basis of legitimate interests. See{' '}
          <a href='#privacyrights'>your privacy rights</a>.
        </p>
        <h3>
          <u>
            <em>If you are located in Canada, this section applies to you.</em>
          </u>
        </h3>
        <p>
          We may process your information if you have given us specific permission (i.e., express
          consent) to use your personal information for a specific purpose, or in situations where
          your permission can be inferred (i.e., implied consent). You can{' '}
          <a href='#withdrawconsent'>withdraw your consent</a> at any time.
        </p>
        <p>
          In some exceptional cases, we may be legally permitted under applicable law to process
          your information without your consent, including, for example:
        </p>
        <ul className='list-inside list-disc'>
          <li>
            If collection is clearly in the interests of an individual and consent cannot be
            obtained in a timely way
          </li>
          <li>For investigations and fraud detection and prevention</li>
          <li>For business transactions provided certain conditions are met</li>
          <li>
            If it is contained in a witness statement and the collection is necessary to assess,
            process, or settle an insurance claim
          </li>
          <li>
            For identifying injured, ill, or deceased persons and communicating with next of kin
          </li>
          <li>
            If we have reasonable grounds to believe an individual has been, is, or may be victim of
            financial abuse
          </li>
          <li>
            If it is reasonable to expect collection and use with consent would compromise the
            availability or the accuracy of the information and the collection is reasonable for
            purposes related to investigating a breach of an agreement or a contravention of the
            laws of Canada or a province
          </li>
          <li>
            If disclosure is required to comply with a subpoena, warrant, court order, or rules of
            the court relating to the production of records
          </li>
          <li>
            If it was produced by an individual in the course of their employment, business, or
            profession and the collection is consistent with the purposes for which the information
            was produced
          </li>
          <li>If the collection is solely for journalistic, artistic, or literary purposes</li>
          <li>If the information is publicly available and is specified by the regulations</li>
        </ul>
      </>
    ),
  },
  {
    heading: 'WHEN AND WITH WHOM DO WE SHARE YOUR PERSONAL INFORMATION?',
    id: 'whoshare',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          We share information with the companies that help us run Dotabod. We do not sell it for
          money.
        </p>
        <div className='my-4 overflow-x-auto'>
          <table className='w-full text-start [&_td]:py-1.5 [&_td]:pe-4 [&_td]:align-top'>
            <thead>
              <tr>
                <th className='text-start'>Company</th>
                <th className='text-start'>What for</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <a
                    href='https://www.twitch.tv/p/legal/privacy-notice/'
                    target='_blank'
                    rel='noreferrer'
                  >
                    Twitch
                  </a>
                </td>
                <td>Sign-in, chat, predictions and clips</td>
              </tr>
              <tr>
                <td>
                  <a
                    href='https://store.steampowered.com/privacy_agreement/'
                    target='_blank'
                    rel='noreferrer'
                  >
                    Valve (Steam) and OpenDota
                  </a>
                </td>
                <td>Match, rank and profile lookups by Steam ID</td>
              </tr>
              <tr>
                <td>
                  <a
                    href='https://www.cloudflare.com/privacypolicy/'
                    target='_blank'
                    rel='noreferrer'
                  >
                    Cloudflare
                  </a>
                </td>
                <td>Hosting, delivery and protection of the website</td>
              </tr>
              <tr>
                <td>
                  <a href='https://stripe.com/privacy' target='_blank' rel='noreferrer'>
                    Stripe
                  </a>
                </td>
                <td>Card payments and invoices</td>
              </tr>
              <tr>
                <td>
                  <a
                    href='https://www.paypal.com/us/legalhub/privacy-full'
                    target='_blank'
                    rel='noreferrer'
                  >
                    PayPal
                  </a>
                </td>
                <td>PayPal payments</td>
              </tr>
              <tr>
                <td>
                  <a href='https://nowpayments.io/privacy-policy' target='_blank' rel='noreferrer'>
                    NOWPayments, and OpenNode for older invoices
                  </a>
                </td>
                <td>Cryptocurrency payments</td>
              </tr>
              <tr>
                <td>
                  <a
                    href='https://legal.hubspot.com/privacy-policy'
                    target='_blank'
                    rel='noreferrer'
                  >
                    HubSpot
                  </a>
                </td>
                <td>
                  Support chat, contact forms and contact records (email, Twitch username, plan,
                  language and whether Dota 2 is connected). Visit tracking only with marketing
                  consent
                </td>
              </tr>
              <tr>
                <td>
                  <a href='https://sentry.io/privacy/' target='_blank' rel='noreferrer'>
                    Sentry
                  </a>
                </td>
                <td>
                  Error reports and page speed. Recordings and your account details only with
                  analytics consent
                </td>
              </tr>
              <tr>
                <td>
                  <a href='https://policies.google.com/privacy' target='_blank' rel='noreferrer'>
                    Google
                  </a>
                </td>
                <td>Google Analytics, only with analytics consent</td>
              </tr>
              <tr>
                <td>
                  <a href='https://www.deepl.com/privacy' target='_blank' rel='noreferrer'>
                    DeepL
                  </a>
                </td>
                <td>Translation of in-game chat, if a streamer turns it on</td>
              </tr>
              <tr>
                <td>
                  <a
                    href='https://openai.com/policies/privacy-policy/'
                    target='_blank'
                    rel='noreferrer'
                  >
                    OpenAI
                  </a>
                </td>
                <td>Automated checks for abusive text</td>
              </tr>
              <tr>
                <td>Last.fm and 7TV</td>
                <td>Song and emote features, if you connect them</td>
              </tr>
              <tr>
                <td>BetterTTV, 7TV, FrankerFaceZ, Imgur, Twitch and Steam image servers</td>
                <td>
                  Emotes and pictures on our pages. Your browser may load them directly, which
                  shares your IP address
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          We also use hosting and backup providers for our servers and databases. We may share
          information in these situations too:
        </p>
        <ul className='list-inside list-disc'>
          <li>
            <strong>People you choose.</strong> Managers and moderators you approve can see and
            change your Dotabod settings.
          </li>
          <li>
            <strong>Legal reasons.</strong> When the law requires it, or to protect someone&apos;s
            rights or safety.
          </li>
          <li>
            <strong>Business transfers.</strong> If Dotabod is sold or merged, your information may
            move to the new owner, who must keep honoring this notice.
          </li>
        </ul>
      </>
    ),
  },
  {
    heading: 'DO WE USE COOKIES AND OTHER TRACKING TECHNOLOGIES?',
    id: 'cookies',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          Yes. Optional ones stay off until you allow them, wherever you live.
        </p>
        <p>
          Necessary cookies sign you in and keep the site secure. Support chat, analytics and
          marketing cookies are optional. You can change your mind at any time through{' '}
          <strong>Your Privacy Choices</strong> at the bottom of every page. The{' '}
          <a href='https://dotabod.com/cookies' target='_blank' rel='noreferrer'>
            Cookie Policy
          </a>{' '}
          lists each cookie and how long it lasts.
        </p>
        <p>We do not show third-party ads on Dotabod.</p>
      </>
    ),
  },
  {
    heading: 'HOW DO WE HANDLE YOUR SOCIAL LOGINS?',
    id: 'sociallogins',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          You sign in to Dotabod with Twitch.
        </p>
        <p>
          We never see your Twitch password. Twitch shows you which permissions we ask for before
          you approve them. You can disconnect Dotabod at any time in your{' '}
          <a href='https://www.twitch.tv/settings/connections' target='_blank' rel='noreferrer'>
            Twitch connection settings
          </a>
          . Disconnecting stops our access but does not delete your Dotabod account. To do that, use{' '}
          <a href='https://dotabod.com/dashboard/data'>your data page</a>.
        </p>
      </>
    ),
  },
  {
    heading: 'HOW LONG DO WE KEEP YOUR INFORMATION?',
    id: 'inforetain',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          We keep account information until you delete your account, and some records for longer
          when the law requires it.
        </p>
        <ul className='list-inside list-disc'>
          <li>
            <strong>Account, settings and match history:</strong> until you delete your account.
          </li>
          <li>
            <strong>Support history:</strong> until you delete your account or ask us to erase it.
          </li>
          <li>
            <strong>Match data about other players, and results from reading Twitch clips:</strong>{' '}
            as long as match features need it. Email us if you want yours erased.
          </li>
          <li>
            <strong>Payment records:</strong> as long as tax and accounting law requires. Stripe,
            PayPal and crypto processors keep their own records.
          </li>
          <li>
            <strong>Error reports and analytics:</strong> for the retention period set in Sentry and
            Google Analytics.
          </li>
          <li>
            <strong>Backups:</strong> deleted information can stay in backups until they are
            replaced. We do not use it for anything else.
          </li>
        </ul>
      </>
    ),
  },
  {
    heading: 'IS YOUR INFORMATION TRANSFERRED INTERNATIONALLY?',
    id: 'transfers',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          Yes. Dotabod is based in the United States, and so are many of the companies we use.
        </p>
        <p>
          If you live in the EEA, UK or Switzerland, the United States may not protect your
          information the way your own country does. When we send it to another company, we rely on
          the safeguards the law provides for. These include the European Commission&apos;s standard
          contractual clauses, the UK addendum, and the EU-US Data Privacy Framework for companies
          that take part. Email <a href='mailto:privacy@dotabod.com'>privacy@dotabod.com</a> to ask
          which one applies.
        </p>
      </>
    ),
  },
  {
    heading: 'HOW DO WE KEEP YOUR INFORMATION SAFE?',
    id: 'infosafe',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          We aim to protect your personal information through a system of organizational and
          technical security measures.
        </p>
        <p>
          We have implemented appropriate and reasonable technical and organizational security
          measures designed to protect the security of any personal information we process. However,
          despite our safeguards and efforts to secure your information, no electronic transmission
          over the Internet or information storage technology can be guaranteed to be 100% secure,
          so we cannot promise or guarantee that hackers, cybercriminals, or other unauthorized
          third parties will not be able to defeat our security and improperly collect, access,
          steal, or modify your information. Although we will do our best to protect your personal
          information, transmission of personal information to and from our Services is at your own
          risk. You should only access the Services within a secure environment.
        </p>
      </>
    ),
  },
  {
    heading: 'DO WE COLLECT INFORMATION FROM MINORS?',
    id: 'infominors',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          We do not knowingly collect data from or market to children under 18 years of age.
        </p>
        <p>
          We do not knowingly collect, solicit data from, or market to children under 18 years of
          age, nor do we knowingly sell such personal information. By using the Services, you
          represent that you are at least 18 or that you are the parent or guardian of such a minor
          and consent to such minor dependent&apos;s use of the Services. If we learn that personal
          information from users less than 18 years of age has been collected, we will deactivate
          the account and take reasonable measures to promptly delete such data from our records. If
          you become aware of any data we may have collected from children under age 18, please
          contact us at <a href='mailto:dpo@dotabod.com'>dpo@dotabod.com</a>.
        </p>
      </>
    ),
  },
  {
    heading: 'WHAT ARE YOUR PRIVACY RIGHTS?',
    id: 'privacyrights',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          Wherever you live, you can see, correct, download or delete your information, and change
          your cookie choices.
        </p>
        <ul className='list-inside list-disc'>
          <li>
            <strong>Access and copy.</strong> Download your data from{' '}
            <a href='https://dotabod.com/dashboard/data'>your data page</a>.
          </li>
          <li>
            <strong>Delete.</strong> Delete your account on the same page. This cancels card and
            PayPal subscriptions and erases your support contact.
          </li>
          <li>
            <strong>Correct.</strong> Change your settings in the dashboard. Your name, picture and
            email come from Twitch.
          </li>
          <li>
            <strong>Restrict or object.</strong> Ask us to stop or limit how we use your
            information.
          </li>
          <li>
            <strong>Move your data.</strong> The download is a JSON file you can take elsewhere.
          </li>
          <li>
            <strong>Withdraw consent.</strong> See below.
          </li>
        </ul>
        <p>
          For anything you cannot do yourself, or if you do not have an account, email{' '}
          <a href='mailto:privacy@dotabod.com'>privacy@dotabod.com</a>. It is free. We reply within
          one month if you are in the EEA, UK or Switzerland, and within 45 days elsewhere, unless
          the law sets a shorter time. If a request is complex and the law allows more time, we will
          tell you why.
        </p>
        <h3 id='withdrawconsent'>Withdrawing your consent</h3>
        <p>
          Choose <strong>Your Privacy Choices</strong> at the bottom of any page. It is as easy to
          turn cookies off as on. Withdrawing does not affect what we did before.
        </p>
        <h3>Complaints</h3>
        <p>
          Please contact us first so we can try to fix it. You can also complain to your{' '}
          <a
            href='https://www.edpb.europa.eu/about-edpb/about-edpb/members_en'
            target='_blank'
            rel='noreferrer'
          >
            data protection authority in the EEA
          </a>
          , the{' '}
          <a href='https://ico.org.uk/make-a-complaint/' target='_blank' rel='noreferrer'>
            UK Information Commissioner
          </a>{' '}
          or the{' '}
          <a href='https://www.edoeb.admin.ch/en' target='_blank' rel='noreferrer'>
            Swiss Federal Data Protection and Information Commissioner
          </a>
          . Elsewhere, contact your local regulator.
        </p>
      </>
    ),
  },
  {
    heading: 'DO WE HONOR BROWSER PRIVACY SIGNALS?',
    id: 'DNT',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          Yes, we honor Global Privacy Control.
        </p>
        <p>
          If your browser sends a{' '}
          <a href='https://globalprivacycontrol.org/' target='_blank' rel='noreferrer'>
            Global Privacy Control
          </a>{' '}
          signal, we treat it as a request to opt out of sale, sharing and targeted advertising. We
          keep analytics and marketing off in that browser and show &quot;Opt-Out Request
          Honored&quot; at the bottom of the page. You do not need an account.
        </p>
        <p>
          We do not respond to the older Do Not Track setting, because there is no agreed standard
          for it. Optional tracking is off by default either way.
        </p>
      </>
    ),
  },
  {
    heading: 'DO UNITED STATES RESIDENTS HAVE SPECIFIC PRIVACY RIGHTS?',
    id: 'uslaws',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          Yes, in many states. We offer the main ones to everyone.
        </p>
        <p>
          This section covers residents of California, Colorado, Connecticut, Delaware, Florida,
          Indiana, Iowa, Kentucky, Maryland, Minnesota, Montana, Nebraska, New Hampshire, New
          Jersey, Oregon, Rhode Island, Tennessee, Texas, Utah and Virginia. It also covers
          residents of Louisiana and Oklahoma from January 1, 2027, and Alabama from May 1, 2027.
          Some of these laws apply only to businesses above a certain size. We honor requests from
          residents of all these states either way.
        </p>
        <h3>Categories of Personal Information We Collect</h3>
        <p>In the past twelve (12) months, we have collected:</p>
        <div className='my-4 overflow-x-auto'>
          <table className='w-full text-start [&_td]:py-1.5 [&_td]:pe-4 [&_td]:align-top'>
            <thead>
              <tr>
                <th className='text-start'>Category</th>
                <th className='text-start'>Examples</th>
                <th className='text-start'>Collected</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>A. Identifiers</td>
                <td>Name, username, email address, IP address, Twitch ID and Steam ID</td>
                <td>YES</td>
              </tr>
              <tr>
                <td>B. Customer records</td>
                <td>Name and contact information</td>
                <td>YES</td>
              </tr>
              <tr>
                <td>C. Protected characteristics</td>
                <td>Age, race, gender and similar</td>
                <td>NO</td>
              </tr>
              <tr>
                <td>D. Commercial information</td>
                <td>Plan, purchases and payment status</td>
                <td>YES</td>
              </tr>
              <tr>
                <td>E. Biometric information</td>
                <td>Fingerprints and voiceprints</td>
                <td>NO</td>
              </tr>
              <tr>
                <td>F. Internet or network activity</td>
                <td>Pages viewed, features used, errors and match activity</td>
                <td>YES</td>
              </tr>
              <tr>
                <td>G. Geolocation data</td>
                <td>
                  Approximate location worked out from an IP address. We do not collect precise
                  location
                </td>
                <td>YES</td>
              </tr>
              <tr>
                <td>H. Audio, electronic or visual information</td>
                <td>
                  Profile pictures, Twitch clips, and page recordings with text and media hidden
                </td>
                <td>YES</td>
              </tr>
              <tr>
                <td>I. Professional information</td>
                <td>Work history</td>
                <td>NO</td>
              </tr>
              <tr>
                <td>J. Education information</td>
                <td>Student records</td>
                <td>NO</td>
              </tr>
              <tr>
                <td>K. Inferences</td>
                <td>Profiles about your preferences or character</td>
                <td>NO</td>
              </tr>
              <tr>
                <td>L. Sensitive personal information</td>
                <td>Twitch access tokens, used only to run Dotabod for you</td>
                <td>YES</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          We get this information from you, Twitch, Steam, OpenDota, your game and your browser.{' '}
          <a href='#infouse'>How we process your information</a> explains why we use it, and{' '}
          <a href='#inforetain'>how long we keep your information</a> explains retention.
        </p>
        <h3>Disclosure, Sale and Sharing</h3>
        <p>
          In the past twelve (12) months, we have disclosed categories A, B, D, F, G, H and L to the
          companies listed in{' '}
          <a href='#whoshare'>when and with whom we share your personal information</a>, for the
          purposes shown there.
        </p>
        <p>
          We do not sell personal information for money, and we do not knowingly sell or share the
          information of anyone under 18. Some state laws define &quot;sale&quot; or
          &quot;sharing&quot; broadly enough that analytics and marketing cookies could count. To
          opt out, choose <strong>Your Privacy Choices</strong> at the bottom of any page, or use a
          browser that sends Global Privacy Control.
        </p>
        <h3>Your Rights</h3>
        <p>
          You have rights under certain US state data protection laws. However, these rights are not
          absolute, and in certain cases, we may decline your request as permitted by law. These
          rights include:
        </p>
        <ul className='list-inside list-disc'>
          <li>
            <strong>Right to know</strong> whether or not we are processing your personal data
          </li>
          <li>
            <strong>Right to access</strong> your personal data
          </li>
          <li>
            <strong>Right to correct</strong> inaccuracies in your personal data
          </li>
          <li>
            <strong>Right to request</strong> the deletion of your personal data
          </li>
          <li>
            <strong>Right to obtain a copy</strong> of the personal data you previously shared with
            us, in a format you can take elsewhere
          </li>
          <li>
            <strong>Right to non-discrimination</strong> for exercising your rights
          </li>
          <li>
            <strong>Right to opt out</strong> of the processing of your personal data if it is used
            for targeted advertising (or sharing as defined under California&apos;s privacy law),
            the sale of personal data, or profiling in furtherance of decisions that produce legal
            or similarly significant effects (&quot;profiling&quot;)
          </li>
        </ul>
        <p>Depending upon the state where you live, you may also have the following rights:</p>
        <ul className='list-inside list-disc'>
          <li>
            Right to access the categories of personal data being processed (as permitted by
            applicable law, including Minnesota&apos;s privacy law)
          </li>
          <li>
            Right to obtain a list of the categories of third parties to which we have disclosed
            personal data (as permitted by applicable law, including California&apos;s and
            Delaware&apos;s privacy law)
          </li>
          <li>
            Right to obtain a list of specific third parties to which we have disclosed personal
            data (as permitted by applicable law, including Minnesota&apos;s and Oregon&apos;s
            privacy law)
          </li>
          <li>
            Right to review, understand, question, and correct how personal data has been profiled
            (as permitted by applicable law, including Minnesota&apos;s privacy law)
          </li>
          <li>
            Right to limit use and disclosure of sensitive personal data (as permitted by applicable
            law, including California&apos;s privacy law)
          </li>
          <li>
            Right to opt out of the collection of sensitive data and personal data collected through
            the operation of a voice or facial recognition feature (as permitted by applicable law,
            including Florida&apos;s privacy law)
          </li>
        </ul>
        <h3>How to Exercise Your Rights</h3>
        <p>
          To exercise these rights, you can contact us by visiting{' '}
          <a href='https://dotabod.com/dashboard/data' target='_blank' rel='noreferrer'>
            https://dotabod.com/dashboard/data
          </a>
          , by emailing us at <a href='mailto:usprivacy@dotabod.com'>usprivacy@dotabod.com</a>, or
          by referring to the contact details at the bottom of this document.
        </p>
        <h3>Request Verification</h3>
        <p>
          Upon receiving your request, we will need to verify your identity to determine you are the
          same person about whom we have the information in our system. We will only use personal
          information provided in your request to verify your identity or authority to make the
          request. However, if we cannot verify your identity from the information already
          maintained by us, we may request that you provide additional information for the purposes
          of verifying your identity and for security or fraud-prevention purposes.
        </p>
        <p>
          If you submit the request through an authorized agent, we may need to collect additional
          information to verify your identity before processing your request and the agent will need
          to provide a written and signed permission from you to submit such request on your behalf.
        </p>
        <h3>Appeals</h3>
        <p>
          Under certain US state data protection laws, if we decline to take action regarding your
          request, you may appeal our decision by emailing us at{' '}
          <a href='mailto:privacy@dotabod.com'>privacy@dotabod.com</a>. We will inform you in
          writing of any action taken or not taken in response to the appeal, including a written
          explanation of the reasons for the decisions. If your appeal is denied, you may submit a
          complaint to your state attorney general.
        </p>
        <h3>California &quot;Shine The Light&quot; Law</h3>
        <p>
          California Civil Code Section 1798.83, also known as the &quot;Shine The Light&quot; law,
          permits our users who are California residents to request and obtain from us, once a year
          and free of charge, information about categories of personal information (if any) we
          disclosed to third parties for direct marketing purposes and the names and addresses of
          all third parties with which we shared personal information in the immediately preceding
          calendar year. If you are a California resident and would like to make such a request,
          please submit your request in writing to us by using the contact details provided in the
          section <a href='#contact'>HOW CAN YOU CONTACT US ABOUT THIS NOTICE?</a>
        </p>
      </>
    ),
  },
  {
    heading: 'DO WE MAKE UPDATES TO THIS NOTICE?',
    id: 'policyupdates',
    text: (
      <>
        <p>
          <strong>
            <em>In Short:</em>
          </strong>{' '}
          Yes, we will update this notice as necessary to stay compliant with relevant laws.
        </p>
        <p>
          We may update this Privacy Notice from time to time. The updated version will be indicated
          by an updated &quot;Last updated&quot; date at the top of this Privacy Notice. If we make
          material changes to this Privacy Notice, we will post a notice on the site or contact you
          directly. We encourage you to review this Privacy Notice frequently to be informed of how
          we are protecting your information.
        </p>
      </>
    ),
  },
  {
    heading: 'HOW CAN YOU CONTACT US ABOUT THIS NOTICE?',
    id: 'contact',
    text: (
      <>
        <p>
          If you have questions or comments about this notice, you may contact our Data Protection
          Officer (DPO) by email at <a href='mailto:dpo@dotabod.com'>dpo@dotabod.com</a>, or contact
          us by post at:
        </p>
        <address>
          Dotabod
          <br />
          Data Protection Officer
          <br />
          501 Brazos St
          <br />
          Austin, TX 78701
          <br />
          United States
        </address>
      </>
    ),
  },
  {
    heading: 'HOW CAN YOU REVIEW, UPDATE, OR DELETE THE DATA WE COLLECT FROM YOU?',
    id: 'request',
    text: (
      <p>
        You have the right to request access to the personal information we collect from you,
        details about how we have processed it, correct inaccuracies, or delete your personal
        information. You may also have the right to withdraw your consent to our processing of your
        personal information. These rights may be limited in some circumstances by applicable law.
        To request to review, update, or delete your personal information, please visit:{' '}
        <a href='https://dotabod.com/dashboard/data' target='_blank' rel='noreferrer'>
          https://dotabod.com/dashboard/data
        </a>
        .
      </p>
    ),
  },
]

const contents = sections.map(({ heading, id }) => (
  <li key={id}>
    <a href={`#${id}`}>{heading}</a>
  </li>
))

const policy = sections.map(({ heading, id, text }, index) => (
  <section key={id} id={id}>
    <h2>{`${index + 1}. ${heading}`}</h2>
    {text}
  </section>
))

const PrivacyPolicy: NextPageWithLayout = () => (
  <Container className='py-24'>
    <div>
      <header>
        <h1>PRIVACY POLICY</h1>
        <div>
          <strong>Last updated</strong> <strong>December 22, 2026</strong>
        </div>
      </header>
      <section>
        <p>
          This Privacy Notice for Dotabod (&quot;we,&quot; &quot;us,&quot; or &quot;our&quot;)
          describes how and why we might access, collect, store, use, and/or share
          (&quot;process&quot;) your personal information when you use our services
          (&quot;Services&quot;), including when you:
        </p>
        <ul className='list-inside list-disc'>
          <li>
            Visit our website at{' '}
            <a href='https://dotabod.com' target='_blank' rel='noreferrer'>
              https://dotabod.com
            </a>
            , or any website of ours that links to this Privacy Notice
          </li>
          <li>
            Use Dotabod. Dotabod is an open-source toolkit designed to enhance the Dota 2 streaming
            experience through automated game integration and Twitch chat interaction. Built for
            streamers and their audiences, it solves key streaming challenges.
          </li>
          <li>Engage with us in other related ways, including any sales, marketing, or events</li>
        </ul>
        <p>
          <strong>Questions or concerns?</strong> Reading this Privacy Notice will help you
          understand your privacy rights and choices. We are responsible for making decisions about
          how your personal information is processed. If you still have any questions or concerns,
          please contact us at <a href='mailto:privacy@dotabod.com'>privacy@dotabod.com</a>.
        </p>
      </section>
      <section>
        <h2>SUMMARY OF KEY POINTS</h2>
        <p>
          <strong>
            <em>
              This summary provides key points from our Privacy Notice, but you can find out more
              details about any of these topics by clicking the link following each key point or by
              using our{' '}
            </em>
          </strong>
          <a href='#toc' aria-label='table of contents'>
            <strong>
              <em>table of contents</em>
            </strong>
          </a>
          <strong>
            <em> below to find the section you are looking for.</em>
          </strong>
        </p>
        <ul className='list-inside list-disc'>
          <li>
            <strong>What personal information do we process?</strong> When you visit, use, or
            navigate our Services, we may process personal information depending on how you interact
            with us and the Services, the choices you make, and the products and features you use.
            Learn more about <a href='#personalinfo'>personal information you disclose to us</a>.
          </li>
          <li>
            <strong>Do we process any sensitive personal information?</strong> Only the Twitch
            access tokens that let Dotabod work on your channel, which some US states treat as
            sensitive.{' '}
          </li>
          <li>
            <strong>Do we collect any information from third parties?</strong> Yes. We get
            information from Twitch, Steam and OpenDota.{' '}
          </li>
          <li>
            <strong>How do we process your information?</strong> We process your information to
            provide, improve, and administer our Services, communicate with you, for security and
            fraud prevention, and to comply with law. We may also process your information for other
            purposes with your consent. We process your information only when we have a valid legal
            reason to do so. Learn more about <a href='#infouse'>how we process your information</a>
            .
          </li>
          <li>
            <strong>
              In what situations and with which parties do we share personal information?
            </strong>{' '}
            We share information with the companies that help us run Dotabod, and we name them. We
            do not sell it for money. Learn more about{' '}
            <a href='#whoshare'>when and with whom we share your personal information</a>.
          </li>
          <li>
            <strong>How do we keep your information safe?</strong> We have organizational and
            technical processes and procedures in place to protect your personal information.
            However, no electronic transmission over the internet or information storage technology
            can be guaranteed to be 100% secure, so we cannot promise or guarantee that hackers,
            cybercriminals, or other unauthorized third parties will not be able to defeat our
            security and improperly collect, access, steal, or modify your information. Learn more
            about <a href='#infosafe'>how we keep your information safe</a>.
          </li>
          <li>
            <strong>What are your rights?</strong> Wherever you live, you can see, correct, download
            or delete your information. Learn more about{' '}
            <a href='#privacyrights'>your privacy rights</a>.
          </li>
          <li>
            <strong>How do you exercise your rights?</strong> The easiest way to exercise your
            rights is by visiting{' '}
            <a href='https://dotabod.com/dashboard/data' target='_blank' rel='noreferrer'>
              https://dotabod.com/dashboard/data
            </a>
            , or by contacting us. We will consider and act upon any request in accordance with
            applicable data protection laws.
          </li>
          <li>
            Want to learn more about what we do with any information we collect?
            <a href='#toc'>Review the Privacy Notice in full</a>.
          </li>
        </ul>
      </section>
      <section id='toc'>
        <h2>TABLE OF CONTENTS</h2>
        <ol>{contents}</ol>
      </section>
      {policy}
    </div>
  </Container>
)

PrivacyPolicy.getLayout = function getLayout(page: ReactElement) {
  return (
    <HomepageShell
      seo={{
        canonicalUrl: 'https://dotabod.com/privacy-policy',
        description:
          'Learn about how Dotabod collects, uses, and protects your personal information.',
        title: 'Privacy Policy | Dotabod',
      }}
    >
      {page}
    </HomepageShell>
  )
}

export default PrivacyPolicy
