#!/usr/bin/env -S gjs -m
// The board in a window of its own: `gjs -m linux/app/main.mjs`, which scripts/service.sh app and the launcher run. It
// takes no words: what it needs is the environment's (app.mjs).
import System from 'system';
import { program } from './app.mjs';

if (System.programArgs.length) {
  printerr('linux/app/main.mjs opens the board in a window, and takes no arguments (docs/LINUX.md)');
  System.exit(2);
}

await program().run();
