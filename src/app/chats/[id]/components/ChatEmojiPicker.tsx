'use client';

import React, { useRef, useEffect, useState, useMemo } from 'react';
import { Smile, X, Search, Sparkles, Heart, ThumbsUp, BookOpen, PartyPopper } from 'lucide-react';

export const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '👏', '🔥', '🎉', '✅', '✨', '🚀', '💯', '🙏', '📚'];

export interface EmojiEntry {
  char: string;
  name: string;
  keywords: string[];
}

export const EMOJI_DATA: Array<{
  id: string;
  name: string;
  iconName: string;
  emojis: EmojiEntry[];
}> = [
  {
    id: 'smileys',
    name: 'Smileys & Emotion',
    iconName: 'Smile',
    emojis: [
      { char: '😀', name: 'Grinning Face', keywords: ['smile', 'happy', 'grin'] },
      { char: '😃', name: 'Grinning Face with Big Eyes', keywords: ['smile', 'happy', 'joy'] },
      { char: '😄', name: 'Grinning Face with Smiling Eyes', keywords: ['smile', 'happy', 'pleased'] },
      { char: '😁', name: 'Beaming Face with Smiling Eyes', keywords: ['grin', 'smile', 'happy'] },
      { char: '😆', name: 'Grinning Squinting Face', keywords: ['laugh', 'happy', 'haha'] },
      { char: '😅', name: 'Grinning Face with Sweat', keywords: ['sweat', 'relief', 'nervous'] },
      { char: '🤣', name: 'Rolling on the Floor Laughing', keywords: ['rofl', 'laugh', 'lol', 'funny'] },
      { char: '😂', name: 'Face with Tears of Joy', keywords: ['tears', 'laugh', 'joy', 'haha', 'crying'] },
      { char: '🙂', name: 'Slightly Smiling Face', keywords: ['smile', 'polite'] },
      { char: '🙃', name: 'Upside-Down Face', keywords: ['silly', 'sarcasm', 'irony'] },
      { char: '😉', name: 'Winking Face', keywords: ['wink', 'flirt', 'joke'] },
      { char: '😊', name: 'Smiling Face with Smiling Eyes', keywords: ['blush', 'warm', 'happy', 'friendly'] },
      { char: '😇', name: 'Smiling Face with Halo', keywords: ['angel', 'innocent', 'good'] },
      { char: '🥰', name: 'Smiling Face with Hearts', keywords: ['love', 'adore', 'crush', 'heart'] },
      { char: '😍', name: 'Smiling Face with Heart-Eyes', keywords: ['love', 'heart', 'adore', 'beautiful'] },
      { char: '🤩', name: 'Star-Struck', keywords: ['stars', 'excited', 'wow', 'amazing'] },
      { char: '😘', name: 'Face Blowing a Kiss', keywords: ['kiss', 'love', 'flirt'] },
      { char: '😗', name: 'Kissing Face', keywords: ['kiss', 'neutral'] },
      { char: '😚', name: 'Kissing Face with Closed Eyes', keywords: ['kiss', 'affection'] },
      { char: '😙', name: 'Kissing Face with Smiling Eyes', keywords: ['kiss', 'smile'] },
      { char: '😋', name: 'Face Savoring Food', keywords: ['yum', 'delicious', 'tasty'] },
      { char: '😛', name: 'Face with Tongue', keywords: ['tongue', 'playful', 'silly'] },
      { char: '😜', name: 'Winking Face with Tongue', keywords: ['wink', 'tongue', 'crazy', 'party'] },
      { char: '🤪', name: 'Zany Face', keywords: ['goofy', 'crazy', 'wild'] },
      { char: '😝', name: 'Squinting Face with Tongue', keywords: ['tongue', 'playful'] },
      { char: '🤑', name: 'Money-Mouth Face', keywords: ['money', 'rich', 'dollar', 'cash'] },
      { char: '🤗', name: 'Smiling Face with Open Hands', keywords: ['hug', 'embrace', 'warmth'] },
      { char: '🤭', name: 'Face with Hand Over Mouth', keywords: ['giggle', 'oops', 'secret'] },
      { char: '🤫', name: 'Shushing Face', keywords: ['quiet', 'shh', 'secret'] },
      { char: '🤔', name: 'Thinking Face', keywords: ['think', 'ponder', 'consider', 'hmm'] },
      { char: '🤐', name: 'Zipper-Mouth Face', keywords: ['secret', 'silent', 'zip'] },
      { char: '🤨', name: 'Face with Raised Eyebrow', keywords: ['skeptic', 'doubt', 'suspicious'] },
      { char: '😐', name: 'Neutral Face', keywords: ['neutral', 'meh', 'blank'] },
      { char: '😑', name: 'Expressionless Face', keywords: ['deadpan', 'unimpressed'] },
      { char: '😶', name: 'Face Without Mouth', keywords: ['speechless', 'silent'] },
      { char: '😏', name: 'Smirking Face', keywords: ['smirk', 'cool', 'flirt'] },
      { char: '😒', name: 'Unamused Face', keywords: ['annoyed', 'bored', 'unimpressed'] },
      { char: '🙄', name: 'Face with Rolling Eyes', keywords: ['eyeroll', 'whatever', 'annoyed'] },
      { char: '😬', name: 'Grimacing Face', keywords: ['grimace', 'awkward', 'nervous', 'yikes'] },
      { char: '🤥', name: 'Lying Face', keywords: ['pinocchio', 'lie'] },
      { char: '😌', name: 'Relieved Face', keywords: ['relief', 'calm', 'peace'] },
      { char: '😔', name: 'Pensive Face', keywords: ['sad', 'down', 'thoughtful'] },
      { char: '😪', name: 'Sleepy Face', keywords: ['tired', 'sleep', 'drool'] },
      { char: '🤤', name: 'Drooling Face', keywords: ['drool', 'delicious'] },
      { char: '😴', name: 'Sleeping Face', keywords: ['sleep', 'zzz', 'night'] },
      { char: '😷', name: 'Face with Medical Mask', keywords: ['mask', 'sick', 'doctor'] },
      { char: '🤒', name: 'Face with Thermometer', keywords: ['sick', 'fever', 'ill'] },
      { char: '🤕', name: 'Face with Head-Bandage', keywords: ['hurt', 'injury', 'ouch'] },
      { char: '🤢', name: 'Nauseated Face', keywords: ['sick', 'disgust', 'green'] },
      { char: '🤮', name: 'Face Vomiting', keywords: ['sick', 'puke', 'gross'] },
      { char: '🤧', name: 'Sneezing Face', keywords: ['sneeze', 'cold', 'tissue'] },
      { char: '🥵', name: 'Hot Face', keywords: ['hot', 'heat', 'sweating'] },
      { char: '🥶', name: 'Cold Face', keywords: ['cold', 'freezing', 'ice'] },
      { char: '🥴', name: 'Woozy Face', keywords: ['dizzy', 'drunk', 'confused'] },
      { char: '😵', name: 'Face with Crossed-Out Eyes', keywords: ['dizzy', 'dead', 'ko'] },
      { char: '🤯', name: 'Exploding Head', keywords: ['mind blown', 'shock', 'boom', 'wow'] },
      { char: '🤠', name: 'Cowboy Hat Face', keywords: ['cowboy', 'yeehaw'] },
      { char: '🥳', name: 'Partying Face', keywords: ['party', 'celebrate', 'horn', 'birthday'] },
      { char: '😎', name: 'Smiling Face with Sunglasses', keywords: ['cool', 'sunglasses', 'boss'] },
      { char: '🤓', name: 'Nerd Face', keywords: ['nerd', 'geek', 'glasses', 'smart'] },
      { char: '🧐', name: 'Face with Monocle', keywords: ['inspect', 'curious', 'gentleman'] },
      { char: '😕', name: 'Confused Face', keywords: ['confused', 'puzzled'] },
      { char: '😟', name: 'Worried Face', keywords: ['worried', 'nervous'] },
      { char: '🙁', name: 'Slightly Frowning Face', keywords: ['frown', 'sad'] },
      { char: '😮', name: 'Face with Open Mouth', keywords: ['surprise', 'wow', 'gasp'] },
      { char: '😯', name: 'Hushed Face', keywords: ['surprise', 'silent'] },
      { char: '😲', name: 'Astonished Face', keywords: ['shock', 'amazed', 'wow'] },
      { char: '😳', name: 'Flushed Face', keywords: ['embarrassed', 'blush', 'shock'] },
      { char: '🥺', name: 'Pleading Face', keywords: ['please', 'puppy eyes', 'beg'] },
      { char: '😦', name: 'Frowning Face with Open Mouth', keywords: ['gasp', 'frown'] },
      { char: '😧', name: 'Anguished Face', keywords: ['pain', 'shock'] },
      { char: '📁', name: 'File Folder', keywords: ['file', 'folder'] },
      { char: '😰', name: 'Anxious Face with Sweat', keywords: ['anxious', 'sweat', 'blue'] },
      { char: '😥', name: 'Sad but Relieved Face', keywords: ['whew', 'relief'] },
      { char: '😢', name: 'Crying Face', keywords: ['cry', 'tear', 'sad'] },
      { char: '😭', name: 'Loudly Crying Face', keywords: ['sobbing', 'tears', 'sad', 'crying'] },
      { char: '😱', name: 'Face Screaming in Fear', keywords: ['scream', 'scared', 'munch', 'omg'] },
      { char: '😖', name: 'Confounded Face', keywords: ['distressed', 'quiver'] },
      { char: '😣', name: 'Persevering Face', keywords: ['struggle', 'try'] },
      { char: '😞', name: 'Disappointed Face', keywords: ['sad', 'disappointed'] },
      { char: '😓', name: 'Downcast Face with Sweat', keywords: ['sweat', 'tired'] },
      { char: '😩', name: 'Weary Face', keywords: ['tired', 'frustrated'] },
      { char: '😫', name: 'Tired Face', keywords: ['exhausted', 'whine'] },
      { char: '🥱', name: 'Yawning Face', keywords: ['yawn', 'bored', 'sleepy'] },
      { char: '😤', name: 'Face with Steam From Nose', keywords: ['proud', 'triumph', 'fuming'] },
      { char: '😡', name: 'Enraged Face', keywords: ['angry', 'mad', 'rage', 'red'] },
      { char: '😠', name: 'Angry Face', keywords: ['mad', 'grumpy'] },
      { char: '🤬', name: 'Face with Symbols on Mouth', keywords: ['curse', 'swear', 'mad', 'angry'] },
      { char: '😈', name: 'Smiling Face with Horns', keywords: ['devil', 'mischief'] },
      { char: '👿', name: 'Angry Face with Horns', keywords: ['demon', 'evil'] },
      { char: '💀', name: 'Skull', keywords: ['dead', 'skeleton', 'death', 'dying'] },
      { char: '☠️', name: 'Skull and Crossbones', keywords: ['danger', 'pirate', 'poison'] },
      { char: '💩', name: 'Pile of Poo', keywords: ['poop', 'funny', 'crap'] },
      { char: '🤡', name: 'Clown Face', keywords: ['clown', 'joke', 'circus'] },
      { char: '👹', name: 'Ogre', keywords: ['monster', 'mask'] },
      { char: '👺', name: 'Goblin', keywords: ['tengu', 'monster'] },
      { char: '👻', name: 'Ghost', keywords: ['halloween', 'spooky', 'boo'] },
      { char: '👽', name: 'Alien', keywords: ['ufo', 'space', 'et'] },
      { char: '👾', name: 'Alien Monster', keywords: ['arcade', 'game', 'retro'] },
      { char: '🤖', name: 'Robot', keywords: ['bot', 'ai', 'machine'] },
    ],
  },
  {
    id: 'gestures',
    name: 'Gestures & People',
    iconName: 'ThumbsUp',
    emojis: [
      { char: '👍', name: 'Thumbs Up', keywords: ['like', 'approve', 'good', 'yes', 'ok'] },
      { char: '👎', name: 'Thumbs Down', keywords: ['dislike', 'no', 'bad'] },
      { char: '👏', name: 'Clapping Hands', keywords: ['applause', 'bravo', 'congrats', 'cheer'] },
      { char: '🙌', name: 'Raising Hands', keywords: ['celebrate', 'praise', 'hooray', 'yay'] },
      { char: '👐', name: 'Open Hands', keywords: ['welcome', 'open'] },
      { char: '🤲', name: 'Palms Up Together', keywords: ['prayer', 'dua', 'request'] },
      { char: '🤝', name: 'Handshake', keywords: ['deal', 'agreement', 'partner', 'welcome'] },
      { char: '👊', name: 'Oncoming Fist', keywords: ['fist bump', 'punch'] },
      { char: '✊', name: 'Raised Fist', keywords: ['power', 'solidarity'] },
      { char: '🤛', name: 'Left-Facing Fist', keywords: ['fist bump'] },
      { char: '🤜', name: 'Right-Facing Fist', keywords: ['fist bump'] },
      { char: '🤞', name: 'Crossed Fingers', keywords: ['luck', 'hope', 'wish'] },
      { char: '✌️', name: 'Victory Hand', keywords: ['peace', 'two', 'v'] },
      { char: '🤟', name: 'Love-You Gesture', keywords: ['ily', 'love'] },
      { char: '🤘', name: 'Sign of the Horns', keywords: ['rock on', 'metal'] },
      { char: '👌', name: 'OK Hand', keywords: ['ok', 'perfect', 'fine'] },
      { char: '🤏', name: 'Pinching Hand', keywords: ['little bit', 'small'] },
      { char: '👈', name: 'Backhand Index Pointing Left', keywords: ['point left'] },
      { char: '👉', name: 'Backhand Index Pointing Right', keywords: ['point right'] },
      { char: '👆', name: 'Backhand Index Pointing Up', keywords: ['point up'] },
      { char: '👇', name: 'Backhand Index Pointing Down', keywords: ['point down'] },
      { char: '☝️', name: 'Index Pointing Up', keywords: ['one', 'first', 'up'] },
      { char: '✋', name: 'Raised Hand', keywords: ['high five', 'stop'] },
      { char: '🤚', name: 'Raised Back of Hand', keywords: ['backhand'] },
      { char: '🖐️', name: 'Hand with Fingers Splayed', keywords: ['five', 'hand'] },
      { char: '🖖', name: 'Vulcan Salute', keywords: ['spock', 'live long'] },
      { char: '👋', name: 'Waving Hand', keywords: ['hello', 'hi', 'bye', 'wave'] },
      { char: '🤙', name: 'Call Me Hand', keywords: ['shaka', 'call me', 'phone'] },
      { char: '💪', name: 'Flexed Biceps', keywords: ['muscle', 'strong', 'power', 'gym', 'flex'] },
      { char: '✍️', name: 'Writing Hand', keywords: ['write', 'author', 'pen', 'signing'] },
      { char: '🙏', name: 'Folded Hands', keywords: ['pray', 'please', 'thanks', 'namaste', 'thank you'] },
      { char: '👣', name: 'Footprints', keywords: ['steps', 'walk'] },
      { char: '👀', name: 'Eyes', keywords: ['look', 'see', 'watch', 'peek'] },
      { char: '🧠', name: 'Brain', keywords: ['smart', 'mind', 'think'] },
      { char: '👤', name: 'Bust in Silhouette', keywords: ['user', 'person', 'profile'] },
      { char: '👥', name: 'Busts in Silhouette', keywords: ['users', 'team', 'group'] },
      { char: '🧑‍💻', name: 'Technologist', keywords: ['code', 'developer', 'laptop', 'work'] },
      { char: '🧑‍💼', name: 'Office Worker', keywords: ['consultant', 'business', 'suit'] },
    ],
  },
  {
    id: 'hearts',
    name: 'Hearts & Symbols',
    iconName: 'Heart',
    emojis: [
      { char: '❤️', name: 'Red Heart', keywords: ['love', 'like', 'heart', 'romance'] },
      { char: '🧡', name: 'Orange Heart', keywords: ['heart', 'orange'] },
      { char: '💛', name: 'Yellow Heart', keywords: ['heart', 'yellow', 'friend'] },
      { char: '💚', name: 'Green Heart', keywords: ['heart', 'green', 'nature'] },
      { char: '💙', name: 'Blue Heart', keywords: ['heart', 'blue', 'loyalty'] },
      { char: '💜', name: 'Purple Heart', keywords: ['heart', 'purple'] },
      { char: '🖤', name: 'Black Heart', keywords: ['heart', 'black', 'dark'] },
      { char: '🤍', name: 'White Heart', keywords: ['heart', 'white', 'pure'] },
      { char: '🤎', name: 'Brown Heart', keywords: ['heart', 'brown'] },
      { char: '💔', name: 'Broken Heart', keywords: ['heartbreak', 'sad'] },
      { char: '❣️', name: 'Heart Exclamation', keywords: ['heart', 'punctuation'] },
      { char: '💕', name: 'Two Hearts', keywords: ['love', 'hearts'] },
      { char: '💞', name: 'Revolving Hearts', keywords: ['love', 'hearts'] },
      { char: '💓', name: 'Beating Heart', keywords: ['heartbeat', 'love'] },
      { char: '💗', name: 'Growing Heart', keywords: ['pulse', 'love'] },
      { char: '💖', name: 'Sparkling Heart', keywords: ['sparkle', 'love', 'special'] },
      { char: '💘', name: 'Heart with Arrow', keywords: ['cupid', 'love'] },
      { char: '💝', name: 'Heart with Ribbon', keywords: ['gift', 'love'] },
      { char: '💬', name: 'Speech Balloon', keywords: ['chat', 'message', 'talk'] },
      { char: '💭', name: 'Thought Balloon', keywords: ['think', 'idea'] },
      { char: '🗯️', name: 'Right Anger Bubble', keywords: ['shout', 'mad'] },
      { char: '💯', name: 'Hundred Points', keywords: ['100', 'perfect', 'score', 'score'] },
      { char: '🔥', name: 'Fire', keywords: ['lit', 'hot', 'flame', 'trending'] },
      { char: '✨', name: 'Sparkles', keywords: ['magic', 'shine', 'clean', 'star', 'new'] },
      { char: '🌟', name: 'Glowing Star', keywords: ['star', 'shine', 'gold'] },
      { char: '⭐', name: 'Star', keywords: ['star', 'favorite'] },
      { char: '⚡', name: 'High Voltage', keywords: ['lightning', 'fast', 'power', 'electric'] },
      { char: '💥', name: 'Collision', keywords: ['boom', 'explode', 'bang'] },
      { char: '💫', name: 'Dizzy', keywords: ['stars', 'sparkle'] },
      { char: '💤', name: 'Zzz', keywords: ['sleep', 'tired'] },
      { char: '🔔', name: 'Bell', keywords: ['notification', 'alert', 'ring'] },
      { char: '🔕', name: 'Bell with Slash', keywords: ['mute', 'quiet', 'silent'] },
      { char: '📢', name: 'Loudspeaker', keywords: ['announcement', 'shout'] },
      { char: '📣', name: 'Megaphone', keywords: ['cheer', 'announce'] },
      { char: '💡', name: 'Light Bulb', keywords: ['idea', 'bright', 'innovation', 'smart'] },
      { char: '✅', name: 'Check Mark Button', keywords: ['done', 'yes', 'verified', 'approved'] },
      { char: '❌', name: 'Cross Mark', keywords: ['no', 'cancel', 'wrong'] },
      { char: '⚠️', name: 'Warning', keywords: ['alert', 'caution', 'danger'] },
      { char: '❓', name: 'Question Mark', keywords: ['ask', 'help', 'what'] },
      { char: '❗', name: 'Exclamation Mark', keywords: ['urgent', 'important'] },
    ],
  },
  {
    id: 'publishing',
    name: 'Publishing & Work',
    iconName: 'BookOpen',
    emojis: [
      { char: '📚', name: 'Books', keywords: ['book', 'library', 'publishing', 'author', 'read'] },
      { char: '📖', name: 'Open Book', keywords: ['book', 'read', 'story', 'literature'] },
      { char: '📕', name: 'Closed Book', keywords: ['book', 'red'] },
      { char: '📗', name: 'Green Book', keywords: ['book', 'green'] },
      { char: '📘', name: 'Blue Book', keywords: ['book', 'blue'] },
      { char: '📙', name: 'Orange Book', keywords: ['book', 'orange'] },
      { char: '📓', name: 'Notebook', keywords: ['notes', 'journal'] },
      { char: '📔', name: 'Notebook with Decorative Cover', keywords: ['journal', 'writing'] },
      { char: '📒', name: 'Ledger', keywords: ['binder', 'notes'] },
      { char: '📝', name: 'Memo', keywords: ['write', 'draft', 'paper', 'note', 'document'] },
      { char: '✏️', name: 'Pencil', keywords: ['edit', 'write', 'draw'] },
      { char: '✒️', name: 'Black Nib', keywords: ['fountain pen', 'ink', 'signature'] },
      { char: '🖋️', name: 'Fountain Pen', keywords: ['fountain', 'pen', 'contract'] },
      { char: '🖊️', name: 'Pen', keywords: ['ballpoint', 'write'] },
      { char: '🖌️', name: 'Paintbrush', keywords: ['art', 'design', 'cover'] },
      { char: '🖍️', name: 'Crayon', keywords: ['color', 'kids'] },
      { char: '📄', name: 'Page Facing Up', keywords: ['page', 'document', 'manuscript'] },
      { char: '📃', name: 'Page with Curl', keywords: ['contract', 'paper'] },
      { char: '📑', name: 'Bookmark Tabs', keywords: ['tabs', 'organize'] },
      { char: '📊', name: 'Bar Chart', keywords: ['stats', 'sales', 'growth', 'marketing'] },
      { char: '📈', name: 'Chart Increasing', keywords: ['growth', 'sales', 'profit', 'success'] },
      { char: '📉', name: 'Chart Decreasing', keywords: ['loss', 'down'] },
      { char: '📜', name: 'Scroll', keywords: ['ancient', 'history', 'diploma'] },
      { char: '📋', name: 'Clipboard', keywords: ['checklist', 'task', 'review'] },
      { char: '📁', name: 'File Folder', keywords: ['folder', 'files'] },
      { char: '📂', name: 'Open File Folder', keywords: ['open', 'files'] },
      { char: '📅', name: 'Date Calendar', keywords: ['schedule', 'meeting', 'calendar', 'call'] },
      { char: '📆', name: 'Tear-Off Calendar', keywords: ['date', 'event'] },
      { char: '💼', name: 'Briefcase', keywords: ['business', 'professional', 'work', 'consultant'] },
      { char: '📌', name: 'Pushpin', keywords: ['pin', 'important', 'notice'] },
      { char: '📍', name: 'Round Pushpin', keywords: ['location', 'place'] },
      { char: '📎', name: 'Paperclip', keywords: ['attach', 'attachment', 'link'] },
      { char: '🖇️', name: 'Linked Paperclips', keywords: ['paperclips'] },
      { char: '🏷️', name: 'Label', keywords: ['tag', 'price', 'pricing', 'plan'] },
      { char: '💰', name: 'Money Bag', keywords: ['cash', 'investment', 'budget', 'dollar'] },
      { char: '💵', name: 'Dollar Banknote', keywords: ['dollar', 'usd', 'payment'] },
      { char: '🪙', name: 'Coin', keywords: ['money', 'gold'] },
      { char: '💳', name: 'Credit Card', keywords: ['payment', 'buy', 'checkout'] },
      { char: '💎', name: 'Gem Stone', keywords: ['diamond', 'valuable', 'premium', 'royal'] },
      { char: '🏆', name: 'Trophy', keywords: ['award', 'winner', 'bestseller', 'champion'] },
      { char: '🥇', name: '1st Place Medal', keywords: ['first', 'gold', 'medal'] },
      { char: '🎯', name: 'Direct Hit', keywords: ['target', 'goal', 'bullseye', 'focus'] },
      { char: '🚀', name: 'Rocket', keywords: ['launch', 'fast', 'growth', 'boost'] },
    ],
  },
  {
    id: 'celebrations',
    name: 'Celebration & Fun',
    iconName: 'PartyPopper',
    emojis: [
      { char: '🎉', name: 'Party Popper', keywords: ['celebrate', 'congrats', 'cheers', 'party'] },
      { char: '🎊', name: 'Confetti Ball', keywords: ['celebration', 'festival'] },
      { char: '🎈', name: 'Balloon', keywords: ['birthday', 'celebration'] },
      { char: '🎁', name: 'Wrapped Gift', keywords: ['present', 'gift', 'bonus'] },
      { char: '🎀', name: 'Ribbon', keywords: ['decoration', 'tie'] },
      { char: '🎂', name: 'Birthday Cake', keywords: ['cake', 'celebration'] },
      { char: '🍰', name: 'Shortcake', keywords: ['sweet', 'treat'] },
      { char: '☕', name: 'Hot Beverage', keywords: ['coffee', 'tea', 'break', 'morning'] },
      { char: '🍵', name: 'Teacup Without Handle', keywords: ['tea', 'matcha'] },
      { char: '🍕', name: 'Pizza', keywords: ['food', 'snack'] },
      { char: '🍔', name: 'Hamburger', keywords: ['burger', 'food'] },
      { char: '🥂', name: 'Clinking Glasses', keywords: ['toast', 'celebrate', 'cheers'] },
      { char: '🍾', name: 'Bottle with Popping Cork', keywords: ['champagne', 'celebrate'] },
      { char: '🍻', name: 'Clinking Beer Mugs', keywords: ['cheers', 'drinks'] },
      { char: '🎮', name: 'Video Game', keywords: ['gaming', 'play'] },
      { char: '🎨', name: 'Artist Palette', keywords: ['art', 'design', 'creative'] },
      { char: '🎭', name: 'Performing Arts', keywords: ['theater', 'drama'] },
      { char: '🎬', name: 'Clapper Board', keywords: ['movie', 'video', 'action'] },
      { char: '🎤', name: 'Microphone', keywords: ['podcast', 'voice', 'sing'] },
      { char: '🎧', name: 'Headphone', keywords: ['audio', 'listen', 'audiobook'] },
    ],
  },
];

interface ChatEmojiPickerProps {
  onSelectEmoji: (emoji: string) => void;
  onClose: () => void;
}

export default function ChatEmojiPicker({
  onSelectEmoji,
  onClose,
}: ChatEmojiPickerProps) {
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<string>('smileys');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoveredEmoji, setHoveredEmoji] = useState<EmojiEntry | null>(null);

  // Close on outside click or ESC key
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        onClose();
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Focus search on open
  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  // Filter emojis based on query
  const filteredEmojis = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const results: EmojiEntry[] = [];
    const seen = new Set<string>();

    for (const cat of EMOJI_DATA) {
      for (const item of cat.emojis) {
        if (seen.has(item.char)) continue;
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesKeyword = item.keywords.some((k) => k.toLowerCase().includes(q));
        if (matchesName || matchesKeyword) {
          results.push(item);
          seen.add(item.char);
        }
      }
    }
    return results;
  }, [searchQuery]);

  const currentCategory = useMemo(() => {
    return EMOJI_DATA.find((c) => c.id === activeTab) || EMOJI_DATA[0];
  }, [activeTab]);

  return (
    <div
      ref={pickerRef}
      className="absolute bottom-full left-2 sm:left-4 mb-2 z-50 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-2xl p-3 w-[320px] sm:w-[360px] animate-fadeIn select-none ring-1 ring-slate-900/5 text-slate-800"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
        <div className="flex items-center gap-1.5">
          <Smile size={16} className="text-amber-500" />
          <span className="text-xs font-bold text-slate-900">Emoji Picker</span>
          <span className="text-[10px] text-slate-400 font-medium">350+ standard</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Close (Esc)"
        >
          <X size={15} />
        </button>
      </div>

      {/* Search Input */}
      <div className="relative mb-2.5">
        <Search
          size={14}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search emojis (smile, heart, book, deal)..."
          className="w-full pl-8 pr-7 py-1.5 bg-slate-100/80 hover:bg-slate-100 focus:bg-white text-xs rounded-xl border border-transparent focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none transition-all placeholder:text-slate-400 text-slate-800 font-medium"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* Quick Reactions Bar */}
      {!searchQuery && (
        <div className="mb-2 pb-2 border-b border-slate-100">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1 px-1 flex items-center justify-between">
            <span>Quick Reactions</span>
            <Sparkles size={11} className="text-amber-400" />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 scrollbar-none">
            {QUICK_EMOJIS.map((emoji, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectEmoji(emoji)}
                className="text-lg p-1 hover:bg-amber-50 rounded-lg transition-transform hover:scale-125 cursor-pointer shrink-0 leading-none"
                title={emoji}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Category Tabs */}
      {!searchQuery && (
        <div className="flex items-center justify-between gap-1 mb-2 bg-slate-100/70 p-1 rounded-xl">
          {EMOJI_DATA.map((cat) => {
            const isActive = activeTab === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveTab(cat.id)}
                className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                  isActive
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 hover:bg-white/50'
                }`}
                title={cat.name}
              >
                {cat.id === 'smileys' && <Smile size={13} />}
                {cat.id === 'gestures' && <ThumbsUp size={13} />}
                {cat.id === 'hearts' && <Heart size={13} />}
                {cat.id === 'publishing' && <BookOpen size={13} />}
                {cat.id === 'celebrations' && <PartyPopper size={13} />}
              </button>
            );
          })}
        </div>
      )}

      {/* Emoji Grid */}
      <div className="h-52 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-200">
        {filteredEmojis !== null ? (
          filteredEmojis.length > 0 ? (
            <div>
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1 mb-1.5">
                Search Results ({filteredEmojis.length})
              </div>
              <div className="grid grid-cols-7 sm:grid-cols-8 gap-1">
                {filteredEmojis.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectEmoji(item.char)}
                    onMouseEnter={() => setHoveredEmoji(item)}
                    onMouseLeave={() => setHoveredEmoji(null)}
                    className="h-9 flex items-center justify-center text-xl rounded-lg hover:bg-indigo-50 hover:scale-125 transition-all cursor-pointer active:scale-95"
                    title={item.name}
                  >
                    {item.char}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-400">
              <Smile size={28} className="text-slate-300 mb-1" />
              <p className="text-xs font-semibold text-slate-600">No emojis found</p>
              <p className="text-[11px] text-slate-400">Try searching &quot;happy&quot;, &quot;fire&quot;, or &quot;book&quot;</p>
            </div>
          )
        ) : (
          <div>
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-1 mb-1.5">
              {currentCategory.name}
            </div>
            <div className="grid grid-cols-7 sm:grid-cols-8 gap-1">
              {currentCategory.emojis.map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSelectEmoji(item.char)}
                  onMouseEnter={() => setHoveredEmoji(item)}
                  onMouseLeave={() => setHoveredEmoji(null)}
                  className="h-9 flex items-center justify-center text-xl rounded-lg hover:bg-indigo-50 hover:scale-125 transition-all cursor-pointer active:scale-95"
                  title={item.name}
                >
                  {item.char}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer Preview Bar */}
      <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs min-h-[28px] px-1">
        {hoveredEmoji ? (
          <div className="flex items-center gap-2 animate-fadeIn truncate">
            <span className="text-xl leading-none">{hoveredEmoji.char}</span>
            <span className="text-[11px] font-bold text-slate-700 truncate">
              {hoveredEmoji.name}
            </span>
          </div>
        ) : (
          <span className="text-[10px] text-slate-400 italic">
            Hover over an emoji to preview
          </span>
        )}
      </div>
    </div>
  );
}
