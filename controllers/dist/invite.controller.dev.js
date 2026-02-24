"use strict";

var bcrypt = require("bcryptjs");

var jwt = require("jsonwebtoken");

var InviteCode = require("../models/InviteCode");

var User = require("../models/User");

var buildCode = function buildCode() {
  var chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var out = "";

  for (var i = 0; i < 8; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }

  return out;
};

exports.createInvite = function _callee(req, res, next) {
  var _req$body, role, email, expiresAt, code, exists, attempts, invite;

  return regeneratorRuntime.async(function _callee$(_context) {
    while (1) {
      switch (_context.prev = _context.next) {
        case 0:
          _context.prev = 0;

          if (!(req.userRole !== "admin")) {
            _context.next = 3;
            break;
          }

          return _context.abrupt("return", res.status(403).json({
            message: "Only admins can create invites"
          }));

        case 3:
          _req$body = req.body, role = _req$body.role, email = _req$body.email, expiresAt = _req$body.expiresAt;

          if (!(!role || !email || !expiresAt)) {
            _context.next = 6;
            break;
          }

          return _context.abrupt("return", res.status(400).json({
            message: "role, email, and expiresAt are required"
          }));

        case 6:
          code = buildCode();
          _context.next = 9;
          return regeneratorRuntime.awrap(InviteCode.findOne({
            code: code,
            isActive: true
          }).lean());

        case 9:
          exists = _context.sent;
          attempts = 0;

        case 11:
          if (!(exists && attempts < 10)) {
            _context.next = 19;
            break;
          }

          code = buildCode();
          _context.next = 15;
          return regeneratorRuntime.awrap(InviteCode.findOne({
            code: code,
            isActive: true
          }).lean());

        case 15:
          exists = _context.sent;
          attempts += 1;
          _context.next = 11;
          break;

        case 19:
          if (!exists) {
            _context.next = 21;
            break;
          }

          return _context.abrupt("return", res.status(500).json({
            message: "Failed to generate unique invite code"
          }));

        case 21:
          _context.next = 23;
          return regeneratorRuntime.awrap(InviteCode.create({
            academyId: req.academyId,
            code: code,
            role: role,
            invitedEmail: email,
            createdByUserId: req.userId,
            maxUses: 1,
            usedCount: 0,
            isActive: true,
            expiresAt: new Date(expiresAt)
          }));

        case 23:
          invite = _context.sent;
          return _context.abrupt("return", res.status(201).json({
            message: "Invite created",
            invite: {
              id: invite._id,
              code: invite.code,
              role: invite.role,
              invitedEmail: invite.invitedEmail,
              expiresAt: invite.expiresAt,
              isActive: invite.isActive
            }
          }));

        case 27:
          _context.prev = 27;
          _context.t0 = _context["catch"](0);
          return _context.abrupt("return", next(_context.t0));

        case 30:
        case "end":
          return _context.stop();
      }
    }
  }, null, null, [[0, 27]]);
};

exports.redeemInvite = function _callee2(req, res, next) {
  var _req$body2, code, email, password, firstName, lastName, normalizedCode, normalizedEmail, invite, existingUser, passwordHash, user, token;

  return regeneratorRuntime.async(function _callee2$(_context2) {
    while (1) {
      switch (_context2.prev = _context2.next) {
        case 0:
          _context2.prev = 0;
          _req$body2 = req.body, code = _req$body2.code, email = _req$body2.email, password = _req$body2.password, firstName = _req$body2.firstName, lastName = _req$body2.lastName;

          if (!(!code || !email || !password)) {
            _context2.next = 4;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "code, email, and password are required"
          }));

        case 4:
          normalizedCode = String(code).trim().toUpperCase();
          normalizedEmail = email.toLowerCase();
          _context2.next = 8;
          return regeneratorRuntime.awrap(InviteCode.findOne({
            code: normalizedCode,
            isActive: true,
            expiresAt: {
              $gt: new Date()
            }
          }));

        case 8:
          invite = _context2.sent;

          if (invite) {
            _context2.next = 11;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Invalid or expired invite code"
          }));

        case 11:
          if (!((invite.invitedEmail || "").toLowerCase() !== normalizedEmail)) {
            _context2.next = 13;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Invite code is for a different email"
          }));

        case 13:
          _context2.next = 15;
          return regeneratorRuntime.awrap(User.findOne({
            email: email.toLowerCase()
          }).lean());

        case 15:
          existingUser = _context2.sent;

          if (!existingUser) {
            _context2.next = 18;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Email already in use"
          }));

        case 18:
          _context2.next = 20;
          return regeneratorRuntime.awrap(bcrypt.hash(password, 10));

        case 20:
          passwordHash = _context2.sent;
          _context2.next = 23;
          return regeneratorRuntime.awrap(User.create({
            academyId: invite.academyId,
            email: email,
            passwordHash: passwordHash,
            firstName: firstName,
            lastName: lastName,
            role: invite.role,
            status: "active",
            invitedByUserId: invite.createdByUserId,
            invitedAt: invite.createdAt,
            inviteAcceptedAt: new Date()
          }));

        case 23:
          user = _context2.sent;
          invite.usedCount = 1;
          invite.isActive = false;
          _context2.next = 28;
          return regeneratorRuntime.awrap(invite.save());

        case 28:
          token = jwt.sign({
            academyId: user.academyId,
            userId: user._id,
            role: user.role
          }, process.env.JWT_SECRET, {
            expiresIn: "7d"
          });
          return _context2.abrupt("return", res.status(201).json({
            message: "Invite redeemed",
            token: token,
            user: {
              id: user._id,
              email: user.email,
              role: user.role,
              academyId: user.academyId
            }
          }));

        case 32:
          _context2.prev = 32;
          _context2.t0 = _context2["catch"](0);
          return _context2.abrupt("return", next(_context2.t0));

        case 35:
        case "end":
          return _context2.stop();
      }
    }
  }, null, null, [[0, 32]]);
};