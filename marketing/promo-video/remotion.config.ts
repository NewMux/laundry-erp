import fs from 'node:fs';
import { Config } from '@remotion/cli/config';

// Use the machine's Chrome headless shell when there is one (no download needed); else Remotion fetches its own.
const shell = process.env.REMOTION_BROWSER ?? '/opt/pw-browsers/chromium_headless_shell';
if (fs.existsSync(shell)) Config.setBrowserExecutable(shell);

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCodec('h264');
Config.setCrf(17);
Config.setPixelFormat('yuv420p');
Config.setAudioCodec('aac');
Config.setAudioBitrate('256k');
Config.setConcurrency(4);
Config.setOverwriteOutput(true);
