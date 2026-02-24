"use strict";

var bcrypt = require("bcryptjs");

var jwt = require("jsonwebtoken");

var Academy = require("../models/Academy");

var User = require("../models/User");

var buildSlug = function buildSlug(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
};

var resolveAcademySlug = function resolveAcademySlug(academyName, requestedSlug) {
  var base, exact, i, candidate, exists;
  return regeneratorRuntime.async(function resolveAcademySlug$(_context) {
    while (1) {
      switch (_context.prev = _context.next) {
        case 0:
          base = buildSlug(requestedSlug || academyName);

          if (base) {
            _context.next = 3;
            break;
          }

          return _context.abrupt("return", null);

        case 3:
          _context.next = 5;
          return regeneratorRuntime.awrap(Academy.findOne({
            slug: base
          }).lean());

        case 5:
          exact = _context.sent;

          if (exact) {
            _context.next = 8;
            break;
          }

          return _context.abrupt("return", base);

        case 8:
          if (!requestedSlug) {
            _context.next = 10;
            break;
          }

          return _context.abrupt("return", null);

        case 10:
          i = 2;

        case 11:
          if (!(i < 1000)) {
            _context.next = 21;
            break;
          }

          candidate = "".concat(base, "-").concat(i);
          _context.next = 15;
          return regeneratorRuntime.awrap(Academy.findOne({
            slug: candidate
          }).lean());

        case 15:
          exists = _context.sent;

          if (exists) {
            _context.next = 18;
            break;
          }

          return _context.abrupt("return", candidate);

        case 18:
          i += 1;
          _context.next = 11;
          break;

        case 21:
          return _context.abrupt("return", null);

        case 22:
        case "end":
          return _context.stop();
      }
    }
  });
};

exports.register = function _callee(req, res) {
  var _req$body, name, slug, email, password, firstName, lastName, existingUser, academySlug, passwordHash, academy, admin, token;

  return regeneratorRuntime.async(function _callee$(_context2) {
    while (1) {
      switch (_context2.prev = _context2.next) {
        case 0:
          _req$body = req.body, name = _req$body.name, slug = _req$body.slug, email = _req$body.email, password = _req$body.password, firstName = _req$body.firstName, lastName = _req$body.lastName;

          if (!(!name || !email || !password)) {
            _context2.next = 3;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "name, email, and password are required"
          }));

        case 3:
          _context2.next = 5;
          return regeneratorRuntime.awrap(User.findOne({
            email: email.toLowerCase()
          }));

        case 5:
          existingUser = _context2.sent;

          if (!existingUser) {
            _context2.next = 8;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Email already in use"
          }));

        case 8:
          _context2.next = 10;
          return regeneratorRuntime.awrap(resolveAcademySlug(name, slug));

        case 10:
          academySlug = _context2.sent;

          if (academySlug) {
            _context2.next = 13;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Invalid or unavailable academy slug"
          }));

        case 13:
          _context2.next = 15;
          return regeneratorRuntime.awrap(bcrypt.hash(password, 10));

        case 15:
          passwordHash = _context2.sent;
          _context2.next = 18;
          return regeneratorRuntime.awrap(Academy.create({
            name: name,
            slug: academySlug
          }));

        case 18:
          academy = _context2.sent;
          _context2.next = 21;
          return regeneratorRuntime.awrap(User.create({
            academyId: academy._id,
            email: email,
            passwordHash: passwordHash,
            firstName: firstName,
            lastName: lastName,
            role: "admin",
            status: "active"
          }));

        case 21:
          admin = _context2.sent;
          academy.ownerUserId = admin._id;
          _context2.next = 25;
          return regeneratorRuntime.awrap(academy.save());

        case 25:
          token = jwt.sign({
            academyId: academy._id,
            userId: admin._id,
            role: admin.role
          }, process.env.JWT_SECRET, {
            expiresIn: "7d"
          });
          res.status(201).json({
            message: "Academy and admin user created",
            token: token,
            academy: {
              id: academy._id,
              name: academy.name,
              slug: academy.slug
            },
            user: {
              id: admin._id,
              email: admin.email,
              role: admin.role
            }
          });

        case 27:
        case "end":
          return _context2.stop();
      }
    }
  });
};

exports.login = function _callee2(req, res) {
  var _req$body2, email, password, normalizedEmail, user, valid, token;

  return regeneratorRuntime.async(function _callee2$(_context3) {
    while (1) {
      switch (_context3.prev = _context3.next) {
        case 0:
          _req$body2 = req.body, email = _req$body2.email, password = _req$body2.password;
          normalizedEmail = typeof email === "string" ? email.toLowerCase() : "";
          _context3.next = 4;
          return regeneratorRuntime.awrap(User.findOne({
            email: normalizedEmail
          }));

        case 4:
          user = _context3.sent;

          if (!(!user || !user.passwordHash)) {
            _context3.next = 7;
            break;
          }

          return _context3.abrupt("return", res.status(401).json({
            message: "Invalid credentials"
          }));

        case 7:
          if (!(user.status !== "active")) {
            _context3.next = 9;
            break;
          }

          return _context3.abrupt("return", res.status(403).json({
            message: "User is not active"
          }));

        case 9:
          _context3.next = 11;
          return regeneratorRuntime.awrap(bcrypt.compare(password, user.passwordHash));

        case 11:
          valid = _context3.sent;

          if (valid) {
            _context3.next = 14;
            break;
          }

          return _context3.abrupt("return", res.status(401).json({
            message: "Invalid credentials"
          }));

        case 14:
          user.lastLoginAt = new Date();
          _context3.next = 17;
          return regeneratorRuntime.awrap(user.save());

        case 17:
          token = jwt.sign({
            academyId: user.academyId,
            userId: user._id,
            role: user.role
          }, process.env.JWT_SECRET, {
            expiresIn: "7d"
          });
          res.json({
            token: token,
            user: {
              id: user._id,
              email: user.email,
              role: user.role,
              academyId: user.academyId
            }
          });

        case 19:
        case "end":
          return _context3.stop();
      }
    }
  });
};