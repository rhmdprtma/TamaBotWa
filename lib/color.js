import chalk from 'chalk'

// Ungu kehitaman
const PURPLE_BLACK = '#2A0A4A' // ungu gelap kehitaman
const PURPLE = '#8B00FF' // ungu terang buat teks

const safeKeyword = (colorName, fallback = PURPLE_BLACK) => {
    try {
        return chalk.keyword(colorName)
    } catch {
        return chalk.hex(fallback)
    }
}

export const color = (text, color) => {
    return !color ? chalk.hex(PURPLE_BLACK)(text) : safeKeyword(color)(text)
}

export const bgcolor = (text, bgcolor) => {
    return !bgcolor ? chalk.bgHex(PURPLE_BLACK).white(text) : (() => {
        try {
            return chalk.bgKeyword(bgcolor)(text)
        } catch {
            return chalk.bgHex(PURPLE_BLACK).white(text)
        }
    })()
}

export const Lognyong = (text, color) => {
    return !color
        ? chalk.hex(PURPLE)('[ ! ] ') + chalk.hex(PURPLE_BLACK)(text)
        : chalk.hex(PURPLE)('=> ') + safeKeyword(color)(text)
}
