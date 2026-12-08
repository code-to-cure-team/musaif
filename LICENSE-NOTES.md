# License and dependency notes

- Source code: written by the Musa’if team for a university hackathon. Choose and add a license (for example MIT) before publishing the repository.
- Runtime dependencies: none. The app uses only browser APIs (getUserMedia, Web Audio, Web Speech API, Intl).
- Build: Python 3 standard library only (`build.py`).
- Tests: Node.js 18+ standard library only.
- Fonts: the page requests its typeface from Google Fonts when online and falls back to system fonts offline.
- Data: all scenarios, labels and phrases are synthetic. No personal or health data is included.
- Speech-to-text: when the browser's Web Speech API is used in Google Chrome, audio is processed by Google's speech service under the browser's terms.
