// Learn more: https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Code shared with the web app lives outside this project: ../packages/shared [MOB-02].
// Metro must watch it; the import alias comes from tsconfig.json "paths".
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, '../packages/shared')];

module.exports = config;
