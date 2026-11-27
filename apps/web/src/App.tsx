import type { ReactNode } from 'react'
import { Clip } from './Clip'
import { DOWNLOAD_URL } from './config'

const Wordmark = ({ className = '' }: { className?: string }) => (
  <span className={`wordmark ${className}`} aria-label="margin">
    <span aria-hidden="true">
      marg
      <span className="wordmark-i">
        ı<span className="wordmark-dot" />
      </span>
      n
    </span>
  </span>
)

const Lockup = () => (
  <a className="lockup" href="#top" aria-label="Margin, back to the top">
    <img className="lockup-icon lockup-icon-dark" src="/brand/margin-icon-dark.svg" alt="" width={30} height={30} />
    <Wordmark />
  </a>
)

const Download = ({ big = false }: { big?: boolean }) => (
  <a className={`btn btn-primary${big ? ' btn-big' : ''}`} href={DOWNLOAD_URL}>
    Download for Mac
  </a>
)

/** a section laid out like a note: the heading and text in the column, Margin's remark in the margin beside it */
const Section = ({ id, note, title, children }: { id: string; note: string; title: string; children: ReactNode }) => (
  <section className="row section" id={id} aria-labelledby={`${id}-title`}>
    <p className="aside">{note}</p>
    <div className="main">
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </div>
  </section>
)

const HERO_SUB =
  'Margin listens to the call while you jot down what matters. When it ends, Margin fills in the rest of the note and lists who is doing what. The audio, the transcript and the note stay on your Mac.'

export function App() {
  return (
    <>
      <a className="skip" href="#main">
        Skip to the content
      </a>
      <header className="top" id="top">
        <div className="top-inner">
          <Lockup />
          <Download />
        </div>
      </header>

      <main id="main" className="page">
        <section className="row hero" aria-labelledby="hero-title">
          <p className="aside hero-aside">Your words in ink. Margin’s in grey.</p>
          <div className="main">
            <h1 id="hero-title">Notes from your meetings, written on your Mac.</h1>
            <p className="lede">
              {HERO_SUB.split(' ').map((w, i) => (
                <span key={i} className="word" style={{ animationDelay: `${300 + i * 16}ms` }}>
                  {w}{' '}
                </span>
              ))}
            </p>
            <div className="cta">
              <Download />
              <span className="req">For Macs with Apple silicon, macOS 14.4 or later.</span>
            </div>
          </div>
          <div className="wide">
            <Clip id="MeetingNotes" label="A meeting is recorded while three rough notes are typed. When the call ends, Margin fills in each note and lists two action items." />
          </div>
        </section>

        <Section id="private" note="No Margin server in between." title="Nothing leaves your Mac.">
          <p className="body">Margin does all of its listening and writing on the Mac in front of you. You can record a client call without sending it to anyone.</p>
          <dl className="facts">
            <div>
              <dt>The transcript</dt>
              <dd>Apple’s on-device speech writes it on macOS 26. On earlier versions, Whisper does, running on your Mac.</dd>
            </div>
            <div>
              <dt>The notes</dt>
              <dd>A local model writes the summary and finds the action items. It runs on your Mac’s own chip.</dd>
            </div>
            <div>
              <dt>Voices</dt>
              <dd>The voiceprints Margin uses to tell people apart are kept in its database on this Mac.</dd>
            </div>
          </dl>
        </Section>

        <Section id="hybrid" note="Teams names for the call. Voices for the room." title="Everyone in a hybrid meeting, by name.">
          <p className="body">
            Join the Teams call on your Mac while you sit in the room. People on the call keep the names Teams shows. The people around the table all come through
            one mic, so after the meeting Margin tells their voices apart. Name a voice once, and Margin knows it next time.
          </p>
          <Clip id="RoomVoices" label="A board review with three voices in the room and two people on Teams. Person 1 is named Maya Lindqvist and Person 2 Tom Hale, and every line of theirs takes the name." />
        </Section>

        <Section id="dictation" note="The ums and uhs come out. Your words stay." title="Hold Right Option to dictate, in any app.">
          <p className="body">
            Hold the key, say what you want to write, and let go. Margin types it where your cursor is: an email in Outlook, a message, a form. It spells your names
            and jargon the way your notes do, and leaves your clipboard alone.
          </p>
          <Clip id="Dictation" label="Right Option is held while an email is spoken, filler words included. On release, the email is typed into the message without them." />
        </Section>

        <Section id="iphone" note="Through your own iCloud Drive." title="Your Mac and iPhone, kept in step.">
          <p className="body">
            Record a site walk or a voice note on your iPhone, and it’s on your Mac when you sit down. Notes, tags and action items sync both ways through Margin’s
            folder in your iCloud Drive.
          </p>
          <Clip id="Sync" label="A site walk is recorded on an iPhone. It appears on the Mac, a line is added there, and the line shows up on the iPhone." />
        </Section>

        <Section id="more" note="And the parts you’ll use every day." title="In every note.">
          <div className="more">
            <div className="more-item">
              <h3>Tags</h3>
              <p>Tag a note #client-acme and every meeting with that client is on one page.</p>
              <div className="sample" aria-hidden="true">
                <span className="chip">#client-acme</span>
                <span className="chip">#site</span>
                <span className="chip">#follow-up</span>
              </div>
            </div>
            <div className="more-item">
              <h3>Action items</h3>
              <p>Margin lists what needs doing, who said they’d do it, and the words they said it in. Nothing counts until you approve it.</p>
              <div className="sample sample-action" aria-hidden="true">
                <span className="check" />
                <span className="action-body">
                  <span className="action-text">Send the revised quote</span>
                  <span className="action-meta">Priya, Wednesday</span>
                </span>
                <span className="chip chip-caps">Proposed</span>
              </div>
            </div>
            <div className="more-item">
              <h3>Calendar files</h3>
              <p>Import an .ics file, an exported calendar or a set of invites, and each note is named after its meeting and who was in it.</p>
              <div className="sample sample-file" aria-hidden="true">
                <span className="file-name">Team calendar.ics</span>
                <span className="action-meta">Imported file</span>
              </div>
            </div>
            <div className="more-item">
              <h3>AI apps</h3>
              <p>Claude Code and other AI apps can read your meetings and approved actions over MCP, and mark them done. You turn it on in Settings.</p>
              <div className="sample sample-code" aria-hidden="true">
                <code>claude mcp add margin -- …</code>
              </div>
            </div>
          </div>
        </Section>

        <section className="row closing" id="download" aria-labelledby="download-title">
          <p className="aside">It’s ready when your next meeting is.</p>
          <div className="main">
            <h2 id="download-title">Download Margin for Mac.</h2>
            <div className="cta">
              <Download big />
              <span className="req">For Macs with Apple silicon, macOS 14.4 or later.</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="foot-inner">
          <Wordmark className="wordmark-small" />
          <p>
            Margin is built on <a href="https://github.com/FrigadeHQ/yogurt">Yogurt</a>, open source under the MIT licence.
          </p>
        </div>
      </footer>
    </>
  )
}
