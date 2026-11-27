import { projectRepository } from '../../../shared/project'
import { Wordmark } from '../components/Logo'

/** Margin's About: what it is, and the credit Yogurt's MIT licence asks for (its notice ships in LICENSE). */
export function AboutMargin() {
  return <section aria-labelledby="about-margin">
    <h2 id="about-margin" className="settings-section-heading">About Margin</h2>
    <div className="settings-group settings-backup">
      <div className="py-1"><Wordmark height={26} /></div>
      <p className="settings-label">
        Private meeting notes that stay on your devices, synced with the Margin iPhone app through iCloud.
      </p>
      <p className="settings-label text-ink-soft">
        Built on Yogurt, the open-source meeting notes app by Frigade, used under the MIT licence.
      </p>
      <div className="settings-backup-actions settings-about-actions">
        <a className="workspace-button" href={projectRepository} target="_blank" rel="noopener noreferrer">Yogurt on GitHub</a>
      </div>
    </div>
  </section>
}
