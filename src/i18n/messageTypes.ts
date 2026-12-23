// The Japanese messages define the keys and their type; every language has the same files and keys (see tests/i18n.test.cjs).
import errors from '@/messages/ja/errors.json'
import format from '@/messages/ja/format.json'
import common from '@/messages/ja/common.json'
import metadata from '@/messages/ja/metadata.json'
import nav from '@/messages/ja/nav.json'
import account from '@/messages/ja/account.json'
import auth from '@/messages/ja/auth.json'
import settings from '@/messages/ja/settings.json'
import input from '@/messages/ja/input.json'
import devices from '@/messages/ja/devices.json'
import interests from '@/messages/ja/interests.json'
import guide from '@/messages/ja/guide.json'
import about from '@/messages/ja/about.json'
import landing from '@/messages/ja/landing.json'
import sharedResult from '@/messages/ja/sharedResult.json'
import officialPack from '@/messages/ja/officialPack.json'
import home from '@/messages/ja/home.json'
import practice from '@/messages/ja/practice.json'
import wordLists from '@/messages/ja/wordLists.json'
import records from '@/messages/ja/records.json'
import rankings from '@/messages/ja/rankings.json'
import dashboard from '@/messages/ja/dashboard.json'
import globalError from '@/messages/ja/globalError.json'
import notFound from '@/messages/ja/notFound.json'

const messages = { errors, format, common, metadata, nav, account, auth, settings, input, devices, interests, guide, about, landing, sharedResult, officialPack, home, practice, wordLists, records, rankings, dashboard, globalError, notFound }
// Only the type is used: the messages themselves are loaded per language in messages.ts.
export type Messages = typeof messages
