import chalk from 'chalk'

// Ungu kehitaman
const PURPLE_BLACK = '#2A0A4A' // ungu gelap kehitaman
const PURPLE = '#8B00FF' // ungu terang buat teks

export const color = (text, color) => {
    return !color ? chalk.hex(PURPLE_BLACK)(text) : chalk.keyword(color)(text)
}

export const bgcolor = (text, bgcolor) => {
    return !bgcolor ? chalk.bgHex(PURPLE_BLACK).white(text) : chalk.bgKeyword(bgcolor)(text)
}

export const Lognyong = (text, color) => {
    return !color
        ? chalk.hex(PURPLE)('[ ! ] ') + chalk.hex(PURPLE_BLACK)(text)
        : chalk.hex(PURPLE)('=> ') + chalk.keyword(color)(text)
}
