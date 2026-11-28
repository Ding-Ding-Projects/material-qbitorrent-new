// FTP harvest: serves the download folder so finished files can be pulled
// from any device on the LAN. Sign-in uses the owner account. Read-only by
// default: every command that writes, renames or deletes is refused.
import { FtpSrv, FileSystem } from 'ftp-srv';

const WRITE_COMMANDS = ['STOR', 'APPE', 'STOU', 'DELE', 'RMD', 'XRMD', 'MKD', 'XMKD', 'RNFR', 'RNTO', 'SITE'];

class ReadOnlyFs extends FileSystem {
  write() { throw new Error('This FTP server is read-only.'); }
  delete() { throw new Error('This FTP server is read-only.'); }
  mkdir() { throw new Error('This FTP server is read-only.'); }
  rename() { throw new Error('This FTP server is read-only.'); }
  chmod() { throw new Error('This FTP server is read-only.'); }
}

export class FtpHarvest {
  constructor({ root, check, log }) {
    this.root = root;
    this.check = check;
    this.log = log ?? console.log;
    this.server = null;
    this.running = false;
    this.error = null;
  }

  async start({ port, pasvMin, pasvMax, readOnly, publicHost }) {
    await this.stop();
    this.error = null;
    const srv = new FtpSrv({
      url: `ftp://0.0.0.0:${port}`,
      pasv_url: publicHost,
      pasv_min: pasvMin,
      pasv_max: pasvMax,
      anonymous: false,
      greeting: ['Material qBittorrent FTP harvest'],
      blacklist: readOnly ? WRITE_COMMANDS : [],
      log: { info() {}, debug() {}, trace() {}, warn() {}, error: (e) => this.log('ftp', e?.message ?? e), child() { return this; } },
    });
    srv.on('login', ({ connection, username, password }, resolve, reject) => {
      if (!this.check(username, password)) return reject(new Error('Wrong username or password.'));
      this.log('ftp login', connection.ip);
      const Fs = readOnly ? ReadOnlyFs : FileSystem;
      resolve({ fs: new Fs(connection, { root: this.root(), cwd: '/' }) });
    });
    srv.on('client-error', ({ error }) => this.log('ftp client error', error?.message));
    try {
      await srv.listen();
      this.server = srv;
      this.running = true;
    } catch (err) {
      this.error = err.message;
      this.running = false;
      throw err;
    }
  }

  async stop() {
    if (this.server) await this.server.close().catch(() => {});
    this.server = null;
    this.running = false;
  }
}
