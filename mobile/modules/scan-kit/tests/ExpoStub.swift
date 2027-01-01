// The few parts of ExpoModulesCore that Records.swift needs, so the page tools can be tested without the whole app.
import Foundation

public protocol Record { init() }

@propertyWrapper public struct Field<Value> {
  public var wrappedValue: Value
  public init(wrappedValue: Value) { self.wrappedValue = wrappedValue }
}

extension Field where Value: ExpressibleByNilLiteral {
  public init() { self.init(wrappedValue: nil) }
}

open class GenericException<Param>: Error {
  public let param: Param
  public init(_ param: Param) { self.param = param }
  open var reason: String { "" }
}
