"use strict";

var mongoose = require("mongoose");

var bcrypt = require("bcryptjs");

var User = require("../models/User");

var Team = require("../models/Team");

exports.getUsers = function _callee(req, res, next) {
  var filters, users;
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
            message: "Only admins can view users"
          }));

        case 3:
          filters = {
            academyId: req.academyId
          };
          if (req.query.role) filters.role = req.query.role;
          if (req.query.status) filters.status = req.query.status;
          _context.next = 8;
          return regeneratorRuntime.awrap(User.find(filters).select("-passwordHash").sort({
            createdAt: -1
          }).lean());

        case 8:
          users = _context.sent;
          return _context.abrupt("return", res.json({
            count: users.length,
            users: users
          }));

        case 12:
          _context.prev = 12;
          _context.t0 = _context["catch"](0);
          return _context.abrupt("return", next(_context.t0));

        case 15:
        case "end":
          return _context.stop();
      }
    }
  }, null, null, [[0, 12]]);
};

exports.updateUser = function _callee2(req, res, next) {
  var isAdmin, id, existingUser, update, fields, _i, _fields, field, user;

  return regeneratorRuntime.async(function _callee2$(_context2) {
    while (1) {
      switch (_context2.prev = _context2.next) {
        case 0:
          _context2.prev = 0;
          isAdmin = req.userRole === "admin";
          id = req.params.id;

          if (id) {
            _context2.next = 5;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "User id is required"
          }));

        case 5:
          if (mongoose.Types.ObjectId.isValid(id)) {
            _context2.next = 7;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Invalid user id"
          }));

        case 7:
          if (!(!isAdmin && String(req.userId) !== String(id))) {
            _context2.next = 9;
            break;
          }

          return _context2.abrupt("return", res.status(403).json({
            message: "Users can only update their own account"
          }));

        case 9:
          _context2.next = 11;
          return regeneratorRuntime.awrap(User.findOne({
            _id: id,
            academyId: req.academyId
          }).select("role").lean());

        case 11:
          existingUser = _context2.sent;

          if (existingUser) {
            _context2.next = 14;
            break;
          }

          return _context2.abrupt("return", res.status(404).json({
            message: "User not found"
          }));

        case 14:
          update = {};
          fields = isAdmin ? ["firstName", "lastName", "role", "status", "email", "password"] : ["firstName", "lastName", "email", "password"];

          for (_i = 0, _fields = fields; _i < _fields.length; _i++) {
            field = _fields[_i];

            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
              update[field] = req.body[field];
            }
          }

          if (Object.prototype.hasOwnProperty.call(update, "email") && typeof update.email === "string") {
            update.email = update.email.trim().toLowerCase();
          }

          if (!Object.prototype.hasOwnProperty.call(update, "password")) {
            _context2.next = 25;
            break;
          }

          if (!(typeof update.password !== "string" || update.password.trim().length === 0)) {
            _context2.next = 21;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "Password must be a non-empty string"
          }));

        case 21:
          _context2.next = 23;
          return regeneratorRuntime.awrap(bcrypt.hash(update.password, 10));

        case 23:
          update.passwordHash = _context2.sent;
          delete update.password;

        case 25:
          if (!(Object.keys(update).length === 0)) {
            _context2.next = 27;
            break;
          }

          return _context2.abrupt("return", res.status(400).json({
            message: "No valid fields to update"
          }));

        case 27:
          _context2.next = 29;
          return regeneratorRuntime.awrap(User.findOneAndUpdate({
            _id: id,
            academyId: req.academyId
          }, update, {
            returnDocument: "after",
            runValidators: true
          }).select("-passwordHash").lean());

        case 29:
          user = _context2.sent;

          if (user) {
            _context2.next = 32;
            break;
          }

          return _context2.abrupt("return", res.status(404).json({
            message: "User not found"
          }));

        case 32:
          if (!(existingUser.role === "coach" && user.role !== "coach")) {
            _context2.next = 35;
            break;
          }

          _context2.next = 35;
          return regeneratorRuntime.awrap(Team.updateMany({
            academyId: req.academyId,
            coachId: user._id
          }, {
            $set: {
              coachId: null
            }
          }));

        case 35:
          return _context2.abrupt("return", res.json({
            message: "User updated",
            user: user
          }));

        case 38:
          _context2.prev = 38;
          _context2.t0 = _context2["catch"](0);

          if (!(_context2.t0 && _context2.t0.code === 11000)) {
            _context2.next = 42;
            break;
          }

          return _context2.abrupt("return", res.status(409).json({
            message: "Email already in use"
          }));

        case 42:
          return _context2.abrupt("return", next(_context2.t0));

        case 43:
        case "end":
          return _context2.stop();
      }
    }
  }, null, null, [[0, 38]]);
};

exports.deleteUser = function _callee3(req, res, next) {
  var id, deleted;
  return regeneratorRuntime.async(function _callee3$(_context3) {
    while (1) {
      switch (_context3.prev = _context3.next) {
        case 0:
          _context3.prev = 0;

          if (!(req.userRole !== "admin")) {
            _context3.next = 3;
            break;
          }

          return _context3.abrupt("return", res.status(403).json({
            message: "Only admins can delete users"
          }));

        case 3:
          id = req.params.id;

          if (id) {
            _context3.next = 6;
            break;
          }

          return _context3.abrupt("return", res.status(400).json({
            message: "User id is required"
          }));

        case 6:
          if (mongoose.Types.ObjectId.isValid(id)) {
            _context3.next = 8;
            break;
          }

          return _context3.abrupt("return", res.status(400).json({
            message: "Invalid user id"
          }));

        case 8:
          if (!(String(req.userId) === String(id))) {
            _context3.next = 10;
            break;
          }

          return _context3.abrupt("return", res.status(400).json({
            message: "Admin cannot delete their own account"
          }));

        case 10:
          _context3.next = 12;
          return regeneratorRuntime.awrap(User.findOneAndDelete({
            _id: id,
            academyId: req.academyId
          }).lean());

        case 12:
          deleted = _context3.sent;

          if (deleted) {
            _context3.next = 15;
            break;
          }

          return _context3.abrupt("return", res.status(404).json({
            message: "User not found"
          }));

        case 15:
          if (!(deleted.role === "coach")) {
            _context3.next = 18;
            break;
          }

          _context3.next = 18;
          return regeneratorRuntime.awrap(Team.updateMany({
            academyId: req.academyId,
            coachId: deleted._id
          }, {
            $set: {
              coachId: null
            }
          }));

        case 18:
          return _context3.abrupt("return", res.json({
            message: "User deleted",
            userId: deleted._id
          }));

        case 21:
          _context3.prev = 21;
          _context3.t0 = _context3["catch"](0);
          return _context3.abrupt("return", next(_context3.t0));

        case 24:
        case "end":
          return _context3.stop();
      }
    }
  }, null, null, [[0, 21]]);
};